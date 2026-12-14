export const TTL=60*60*1000, MAX_EVENTS=120;
export const stages=['plan','research','code','test','deploy','other'];
export const statuses=['running','done','error','waiting'];
export const URI='ui://oak-live/monitor-v1.html';
const clean=(x,n)=>{if(typeof x!=='string'||!x.trim()||x.length>n)throw Error('文字数または形式が不正です');return x.trim()};
export const validateKey=k=>{if(typeof k!=='string'||!/^[a-f0-9]{64}$/.test(k))throw Error('無効なセッションキー');return k};
export const newKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
export function init(title, now=Date.now()){return {title:clean(title,100),created:now,expires:now+TTL,events:[],closed:false,revision:0}};
export function event(s,a,source='reported',now=Date.now()){
 if(!s||s.expires<=now)throw Error('セッションが存在しないか、有効期限切れです');
 if(s.closed)throw Error('終了済みセッションです');
 const stage=clean(a.stage,20),status=clean(a.status,20),label=clean(a.label,140),id=clean(a.id,60);
 if(!stages.includes(stage)||!statuses.includes(status))throw Error('不正な工程または状態');
 const prior=s.events.findLast(e=>e.id===id&&e.source===source);
 if(prior&&prior.stage!==stage)throw Error('同じIDの工程は変更できません');
 if(prior&&['done','error'].includes(prior.status))throw Error('完了済みIDは再利用できません');
 if(!prior&&s.events.length>=MAX_EVENTS-1)throw Error('イベント上限です');
 if(s.events.length>=MAX_EVENTS)throw Error('イベント上限です');
 if(source==='measured'&&!id.startsWith('m-'))throw Error('invalid measured id');
 if(source==='reported'&&id.startsWith('m-'))throw Error('reserved ID');
 return {...s,revision:s.revision+1,events:[...s.events,{id,stage,status,label,source,at:now}]};
}
export function finish(s,now=Date.now()){if(!s||s.expires<=now)throw Error('セッション期限切れ');if(s.closed)return s;return {...s,closed:true,closedAt:now,revision:s.revision+1}}
export const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const schema=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const str=(maxLength,description)=>({type:'string',maxLength,description});
const key={type:'string',pattern:'^[a-f0-9]{64}$',description:'この作業専用の一時キー'};
const ui={ui:{resourceUri:URI},'openai/outputTemplate':URI};
const base={openWorldHint:false,destructiveHint:false,idempotentHint:false};
export const tools=[
 {name:'start_monitor',title:'作業モニターを開始',description:'ユーザーが作業の可視化を求めた時に開始する。タイトルは短い作業名のみ、個人情報・会話全文・秘密を含めない。',inputSchema:schema({title:str(100,'作業名')}),annotations:{...base,readOnlyHint:false},_meta:{...ui,'openai/ui':{entrypoints:[{type:'thread'}]}}},
 {name:'report_activity',title:'作業状況を報告',description:'監視開始後、実際に着手した工程の開始・完了・失敗を短い要約で報告する。自己申告であり自動計測ではない。未実行を完了と報告しない。秘密や内部推論を送らない。',inputSchema:schema({key,id:str(60,'工程固有ID。同じ工程の開始と完了で共通'),stage:{type:'string',enum:stages},status:{type:'string',enum:statuses},label:str(140,'公開可能な短い進捗要約')}),annotations:{...base,readOnlyHint:false}},
 {name:'read_monitor',title:'モニターを更新',description:'一時キーで現在の作業状況を取得する。',inputSchema:schema({key}),annotations:{...base,readOnlyHint:true,idempotentHint:true}},
 {name:'verify_monitor',title:'計測経路の動作確認',description:'モニター内部の読み書きとイベント記録の実測テスト。外部のAI作業やテストを検証したことにはならない。',inputSchema:schema({key}),annotations:{...base,readOnlyHint:false}},
 {name:'finish_monitor',title:'作業モニターを終了',description:'作業が終了したときにモニターを閉じる。成功を保証する操作ではない。',inputSchema:schema({key}),annotations:{...base,readOnlyHint:false,idempotentHint:true}}
];
export function makeHandler({store,html}){
 async function execute(name,a){
  if(name==='start_monitor'){const key=newKey(),s=init(a.title);await store(key,'init',s);return {key,...s}};
  const key=validateKey(a.key);let s;
  if(name==='read_monitor')s=await store(key,'read');
  else if(name==='report_activity')s=await store(key,'event',a);
  else if(name==='finish_monitor')s=await store(key,'finish');
  else if(name==='verify_monitor'){
    const id='m-'+crypto.randomUUID();s=await store(key,'measure',{id});
  }else throw Error('未知のツール');
  return {key,...s};
 }
 return async req=>{
  const path=new URL(req.url).pathname;
  if(path==='/health'&&req.method==='GET')return json({ok:true,version:'0.1.0'});
  if(path==='/'&&req.method==='GET')return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  if(path!=='/mcp')return json({error:'Not found'},404);
  if(req.method==='GET')return new Response(null,{status:405,headers:{Allow:'POST'}});
  if(req.method!=='POST')return new Response(null,{status:405});
  if(req.headers.has('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return json({error:'Origin denied'},403);
  let m;try{const raw=await req.text();if(raw.length>16384)return json({error:'Request too large'},413);m=JSON.parse(raw)}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},400)}
  if(!m||Array.isArray(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string')return json({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}},400);
  if(!Object.hasOwn(m,'id'))return new Response(null,{status:202});
  const res=result=>json({jsonrpc:'2.0',id:m.id,result});const err=(code,message)=>json({jsonrpc:'2.0',id:m.id,error:{code,message}});
  const p=m.params||{};
  if(m.method==='initialize')return res({protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(p.protocolVersion)?p.protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false},resources:{listChanged:false}},serverInfo:{name:'OAK LIVE',version:'0.1.0'},instructions:'ユーザーが可視化を依頼した場合だけ開始し、実際の作業の短い進捗を report_activity で報告してください。報告は自己申告、verify_monitor のみ内部計測です。会話全文、個人情報、秘密、内部推論は送らず、未確認の作業を成功と記録しないでください。'});
  if(m.method==='ping')return res({});
  if(m.method==='tools/list')return res({tools});
  const resource={uri:URI,name:'OAK LIVE',mimeType:'text/html;profile=mcp-app',_meta:{ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:[]}}}};
  if(m.method==='resources/list')return res({resources:[resource]});
  if(m.method==='resources/templates/list')return res({resourceTemplates:[]});
  if(m.method==='resources/read')return p.uri===URI?res({contents:[{...resource,text:html}]}):err(-32602,'Unknown resource');
  if(m.method==='tools/call'){
   if(!tools.some(t=>t.name===p.name))return err(-32602,'Unknown tool');
   try{const data=await execute(p.name,p.arguments||{});return res({content:[{type:'text',text:'作業モニター: '+data.title+' / 記録 '+data.events.length+' 件'+(data.closed?' / 終了':'')}],structuredContent:data,...(p.name==='start_monitor'?{_meta:ui}:{})})}catch(e){return res({isError:true,content:[{type:'text',text:String(e.message).slice(0,150)}]})}
  }
  return err(-32601,'Method not found');
 };
}
export function apply(s,op,a,now=Date.now()){
 if(op==='init'){if(s)throw Error('Already exists');return a}
 if(!s||s.expires<=now)throw Error('セッションが存在しないか、有効期限切れです');
 if(op==='read')return s;
 if(op==='event')return event(s,a,'reported',now);
 if(op==='finish')return finish(s,now);
 if(op==='measure'){
   const start=event(s,{id:a.id,stage:'test',status:'running',label:'モニター内のイベント記録を検査'},'measured',now);
   return event(start,{id:a.id,stage:'test',status:'done',label:'開始・完了イベント生成を確認'},'measured',Date.now());
 }
 throw Error('Unsupported operation');
}
