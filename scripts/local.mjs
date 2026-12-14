import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {makeHandler,apply} from '../src/core.js';
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
const sessions=new Map();
const handler=makeHandler({html,store:async(k,op,a)=>{for(const [key,s] of sessions)if(s.expires<=Date.now())sessions.delete(key);const s=apply(sessions.get(k),op,a);sessions.set(k,s);return s}});
createServer(async(req,res)=>{try{let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>16384){res.writeHead(413);res.end();return}chunks.push(c)}const r=await handler(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}catch{res.writeHead(500);res.end('Server error')}}).listen(8787,'127.0.0.1',()=>console.log('OAK LIVE http://127.0.0.1:8787'));
