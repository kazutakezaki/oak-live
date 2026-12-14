import html from '../public/index.html';
import {apply,makeHandler,json} from './core.js';
export class Monitor {
 constructor(ctx){this.ctx=ctx;}
 async fetch(req){try{const {op,a}=await req.json();const result=await this.ctx.storage.transaction(async tx=>{const s=await tx.get('state');const next=apply(s,op,a);if(op!=='read'){await tx.put('state',next);}return next;});if(op==='init')await this.ctx.storage.setAlarm(result.expires);return json(result)}catch(e){return json({error:e.message},400)}}
 async alarm(){await this.ctx.storage.deleteAll()}
}
export default {fetch(req,env){return makeHandler({html,store:async(k,op,a)=>{const res=await env.MONITORS.get(env.MONITORS.idFromName(k)).fetch('https://internal/store',{method:'POST',body:JSON.stringify({op,a})});const value=await res.json();if(!res.ok)throw Error(value.error);return value;}})(req)}};
