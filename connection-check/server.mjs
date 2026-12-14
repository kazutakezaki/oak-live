import {createHash} from 'node:crypto';
import {HTML} from './widget.mjs';
import packageInfo from './package.json' with { type: 'json' };

export const VERSION = packageInfo.version;
export const URI = `ui://oak-live/review-v${VERSION.replaceAll('.', '')}.html`;
const compatibleUris = new Set([URI, 'ui://oak-live/review-v032.html', 'ui://oak-live/review-v031.html', 'ui://oak-live/connection-v2.html']);
const stages=['plan','research','code','test','deploy','other'],statuses=['running','done','error','waiting'];
const empty={type:'object',properties:{},additionalProperties:false},eventSchema={type:'object',properties:{stage:{type:'string',enum:stages},status:{type:'string',enum:statuses}},required:['stage','status'],additionalProperties:false};
const output={type:'object',properties:{kind:{type:'string'},version:{type:'string'},receivedAt:{type:'number'},events:{type:'array',items:eventSchema},closed:{type:'boolean'}},required:['kind','version','receivedAt','events','closed'],additionalProperties:false};
const short={type:'string',minLength:1,maxLength:240};
const decisionSchema={type:'object',properties:{choice:short,basis:short,assumption:short,alternative:short,uncertainty:short},required:['choice','basis'],additionalProperties:false};
const reviewEvent={type:'object',properties:{...eventSchema.properties,action:short,result:short,blocker:short,check:short,evidence:short,decision:decisionSchema},required:['stage','status','action'],additionalProperties:false};
const reviewInput={type:'object',properties:{task:{type:'string',minLength:1,maxLength:100},events:{type:'array',items:reviewEvent,maxItems:6},closed:{type:'boolean'}},required:['task','events','closed'],additionalProperties:false};
const reviewOutput={...output,properties:{...output.properties,task:reviewInput.properties.task,events:reviewInput.properties.events},required:[...output.required,'task']};
const annotations={readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true};
const meta={ui:{resourceUri:URI},'openai/outputTemplate':URI,'openai/widgetAccessible':true};
export const tools=[
{name:'open_monitor',title:'OAK LIVEを開く',description:'作業可視化を希望したユーザーに空のモニターを表示する。自動追跡は行わない。',inputSchema:empty,outputSchema:output,annotations,_meta:meta},
{name:'report_progress',title:'作業状況を表示',description:'ユーザーが可視化を求めた作業の実際の着手・完了・失敗を工程ごとに報告する。AI自己申告であり自動計測ではない。未実行を完了にしない。個人情報や秘密は送らない。全工程のスナップショットを返す。',inputSchema:{type:'object',properties:{events:{type:'array',items:eventSchema,maxItems:6},closed:{type:'boolean'}},required:['events','closed'],additionalProperties:false},outputSchema:output,annotations,_meta:meta},
{name:'report_review',title:'作業・判断の詳細を報告',description:'実際の作業、結果、失敗理由、未確認事項、重要な判断の要約と根拠を報告する。非公開の思考過程・会話全文・個人情報・秘密・認証情報を送らない。証拠は実際の非機密の参照だけ。未確認・未実行を完了にしない。AI自己申告であり自動計測ではない。',inputSchema:reviewInput,outputSchema:reviewOutput,annotations,_meta:meta},
{name:'check_connection',title:'接続チェック',description:'モニターのUI資源とサーバー内部処理を確認する。外部作業の検証ではない。',inputSchema:empty,annotations,_meta:{ui:{visibility:['model','app']}}}
].map(t=>({...t,securitySchemes:[{type:'noauth'}],_meta:{...t._meta,securitySchemes:[{type:'noauth'}]}}));
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const snap=(events=[],closed=false)=>({kind:'snapshot',version:VERSION,receivedAt:Date.now(),events,closed});
const clean=(x,n=240)=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=n&&!/[\x00-\x1f\x7f]|[^\s@]+@[^\s@]+\.[^\s@]+|(?:sk-|ghp_|github_pat_|Bearer\s)[a-zA-Z0-9_-]+|-----BEGIN .*PRIVATE KEY-----|(?:https?:\/\/[^\s]*[?&](?:token|key|signature|code)=)/i.test(x);
const only=(x,allowed,required=[])=>plain(x)&&Object.keys(x).every(k=>allowed.includes(k))&&required.every(k=>Object.hasOwn(x,k));
function review(a){
 if(!exact(a,['task','events','closed'])||!clean(a.task,100)||!Array.isArray(a.events)||a.events.length>6||typeof a.closed!=='boolean')throw Error('不正な詳細報告');
 const keys=['stage','status','action','result','blocker','check','evidence','decision'],dk=['choice','basis','assumption','alternative','uncertainty'];
 for(const e of a.events){
 if(!only(e,keys,['stage','status','action'])||!stages.includes(e.stage)||!statuses.includes(e.status)||!clean(e.action))throw Error('不正な工程');
 for(const k of ['result','blocker','check','evidence'])if(Object.hasOwn(e,k)&&!clean(e[k]))throw Error('不正な詳細');
 if(Object.hasOwn(e,'decision')&&(!only(e.decision,dk,['choice','basis'])||Object.values(e.decision).some(v=>!clean(v))))throw Error('不正な判断');
 if(e.status==='done'&&!e.result||e.status==='error'&&!e.blocker||e.status==='waiting'&&!e.check||a.closed&&e.status==='running')throw Error('状態と詳細の不一致');
 }
 if(new Set(a.events.map(e=>e.stage)).size!==a.events.length)throw Error('重複工程');
 return {...snap(a.events,a.closed),task:a.task};
}
export function invoke(name,a={}){
 if(name==='report_review')return review(a);
 if(name==='open_monitor'||name==='check_connection'){if(!exact(a,[]))throw Error('引数なしのツールです');if(name==='open_monitor')return snap();return {kind:'connection_check',version:VERSION,receivedAt:Date.now(),uiResource:URI,passed:HTML.includes('data-ui-version="'+VERSION+'"')&&createHash('sha256').update('oak').digest('hex').length===64&&tools.length===4}}
 if(name!=='report_progress'||!exact(a,['events','closed'])||!Array.isArray(a.events)||a.events.length>6||typeof a.closed!=='boolean'||a.events.some(e=>!exact(e,['stage','status'])||!stages.includes(e.stage)||!statuses.includes(e.status))||new Set(a.events.map(e=>e.stage)).size!==a.events.length)throw Error('不正な工程データ');
 return snap(a.events.map(e=>({stage:e.stage,status:e.status})),a.closed);
}
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export async function handler(req){
 if(req.method==='GET')return new Response(null,{status:405,headers:{allow:'POST','cache-control':'no-store'}});
 if(req.method!=='POST')return new Response(null,{status:405,headers:{allow:'POST'}});
 if(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return json({error:'Origin denied'},403);
 if(Number(req.headers.get('content-length'))>8192)return json({error:'Request too large'},413);
 let m;try{const reader=req.body.getReader();const decoder=new TextDecoder();let raw='',n=0;for(;;){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>8192){await reader.cancel();return json({error:'Request too large'},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode();m=JSON.parse(raw)}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},400)}
 if(!plain(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string')return json({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}},400);
 if(!Object.hasOwn(m,'id'))return new Response(null,{status:202});
 const result=r=>json({jsonrpc:'2.0',id:m.id,result:r}),error=(code,message)=>json({jsonrpc:'2.0',id:m.id,error:{code,message}}),p=plain(m.params)?m.params:{};
 const resource={uri:URI,name:'OAK LIVE',mimeType:'text/html;profile=mcp-app',_meta:{ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:[]}}}};
 switch(m.method){
 case 'initialize':return result({protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(p.protocolVersion)?p.protocolVersion:'2025-11-25',capabilities:{tools:{},resources:{}},serverInfo:{name:'OAK LIVE',version:VERSION},instructions:'本人用作業レビューです。可視化を求められた場合は report_review で実際の作業・結果・失敗・未確認事項・重要な判断の要約を報告してください。内部思考、秘密、個人情報は送らず、未実行を完了にしないでください。'});
 case 'ping':return result({});
 case 'tools/list':return result({tools});
 case 'resources/list':return result({resources:[resource]});
 case 'resources/templates/list':return result({resourceTemplates:[]});
 case 'resources/read':return compatibleUris.has(p.uri)?result({contents:[{...resource,uri:p.uri,text:HTML}]}):error(-32602,'Unknown resource');
 case 'tools/call':if(!tools.some(t=>t.name===p.name))return error(-32602,'Unknown tool');try{const data=invoke(p.name,p.arguments??{});return result({content:[{type:'text',text:data.kind==='snapshot'?'作業の報告時点を表示します。':'内部チェック '+(data.passed?'合格':'失敗')}],structuredContent:data})}catch{return result({isError:true,content:[{type:'text',text:'不正なツール入力です'}]})}
 default:return error(-32601,'Method not found');
 }
}
