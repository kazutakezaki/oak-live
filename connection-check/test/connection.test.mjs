import {test} from 'node:test';import assert from 'node:assert/strict';import {handler,invoke,URI,VERSION,tools} from '../server.mjs';let id=0;async function rpc(method,params){const r=await handler(new Request('https://example.test/mcp',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})}));return (await r.json()).result}
test('MCP discovery and UI',async()=>{assert.equal((await rpc('initialize',{protocolVersion:'2025-11-25'})).serverInfo.version,VERSION);assert.equal((await rpc('tools/list')).tools.length,4);const r=await rpc('resources/read',{uri:URI});assert.equal(r.contents[0].mimeType,'text/html;profile=mcp-app');assert.match(r.contents[0].text,/OAK LIVE/);assert.match(r.contents[0].text,/ui\/initialize/)});
test('report snapshot',async()=>{const r=await rpc('tools/call',{name:'report_progress',arguments:{events:[{stage:'code',status:'running'}],closed:false}});assert.equal(r.structuredContent.events[0].stage,'code');assert.equal(invoke('open_monitor').events.length,0)});
test('checks and read-only annotations',()=>{assert.equal(invoke('check_connection').passed,true);assert.ok(tools.every(t=>t.annotations.readOnlyHint))});
test('no extra fields, invalid values or duplicate stages',()=>{assert.throws(()=>invoke('open_monitor',{secret:'x'}));assert.throws(()=>invoke('report_progress',{events:[{stage:'code',status:'running',text:'secret'}],closed:false}));assert.throws(()=>invoke('report_progress',{events:[{stage:'code',status:'done'},{stage:'code',status:'running'}],closed:false}));assert.throws(()=>invoke('report_progress',{events:[{stage:'x',status:'done'}],closed:false}))});
test('transport protection',async()=>{assert.equal((await handler(new Request('https://example.test/mcp'))).status,405);assert.equal((await handler(new Request('https://example.test/mcp',{method:'POST',headers:{origin:'https://evil.test'},body:'{}'}))).status,403);assert.equal((await handler(new Request('https://example.test/mcp',{method:'POST',body:'x'.repeat(8193)}))).status,413)});

test('review supports actual results and rejects inconsistent or sensitive inputs',async()=>{const event={stage:'code',status:'done',action:'実装した',result:'変更を保存',check:'実機確認',decision:{choice:'既存認証を維持',basis:'現行接続を壊さない'}};const args={task:'試作',events:[event],closed:true};const r=await rpc('tools/call',{name:'report_review',arguments:args});assert.equal(r.structuredContent.task,'試作');assert.deepEqual(r.structuredContent.events,[event]);for(const e of [{stage:'code',status:'done',action:'実装'},{stage:'code',status:'error',action:'実装'},{stage:'code',status:'running',action:'実装'},{...event,action:'x'.repeat(241)},{...event,action:'a@example.test'},{...event,decision:{choice:'選択',basis:'理由',hiddenThought:'private'}}])assert.throws(()=>invoke('report_review',{...args,events:[e]}));assert.equal(invoke('report_progress',{events:[{stage:'code',status:'done'}],closed:true}).events.length,1)});
test('mascot UI and script',async()=>{const html=(await rpc('resources/read',{uri:URI})).contents[0].text;assert.match(html,/id="mascot"/);assert.match(html,/aria-expanded/);assert.match(html,/prefers-reduced-motion/);assert.match(html,/重要な判断と根拠/);assert.match(html,/デモ：/);assert.doesNotMatch(html,/innerHTML/);const script=html.match(/<script type="module">([\s\S]+)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script));});

test('private gate rejects anonymous and forged authentication',async()=>{
 const {default:gate}=await import('../api/mcp.mjs');
 const req=headers=>new Request('https://example.test/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})});
 const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 const fake=b64({alg:'none',kid:'fake'})+'.'+b64({email:'fake@example.test',exp:Date.now()/1000+1000})+'.fake';
 for(const headers of [{},{'Cf-Access-Jwt-Assertion':'invalid'},{'Cf-Access-Jwt-Assertion':fake},{'Cf-Access-Authenticated-User-Email':'fake@example.test'}]){
 const res=await gate.fetch(req(headers));assert.equal(res.status,401);assert.equal(res.headers.get('cache-control'),'no-store');
 }
});

test('versioned UI resource and compatibility with cached registrations', async () => {
  const { tools: registered } = await rpc('tools/list');
  for (const tool of registered.filter(tool => tool.name !== 'check_connection')) {
    assert.equal(tool._meta.ui.resourceUri, URI);
    assert.equal(tool._meta['openai/outputTemplate'], URI);
  }
  const active = (await rpc('resources/read', { uri: URI })).contents[0];
  for (const uri of ['ui://oak-live/review-v031.html', 'ui://oak-live/connection-v2.html']) {
    const cached = (await rpc('resources/read', { uri })).contents[0];
    assert.equal(cached.uri, uri);
    assert.equal(cached.text, active.text);
  }
  const { readFile } = await import('node:fs/promises');
  const preview = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.equal(active.text, preview.trimEnd());
  assert.ok(active.text.includes('data-ui-version="' + VERSION + '"'));
  assert.ok(active.text.includes('>v' + VERSION + '</span>'));
  assert.match(active.text, /id="mascot"/);
  assert.equal(invoke('check_connection').version, VERSION);
  assert.equal(invoke('check_connection').uiResource, URI);
  const { default: health } = await import('../api/health.mjs');
  const response = health.fetch();
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true, version: VERSION, uiResource: URI, mode: 'stateless-review' });
});
