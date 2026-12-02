// Loopback-only development identity simulation. Never included in the Worker.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { openDatabase } from './sqlite-adapter.mjs';
import worker from '../worker/runtime.mjs';
import { executeNode } from '../worker/runtime.mjs';
const root=resolve(import.meta.dirname,'..'),host='127.0.0.1',port=Number(process.env.PORT||4180);
await mkdir(resolve(root,'.local'),{recursive:true});const DB=openDatabase(resolve(root,process.env.AUTOMON_QA==='1'?'.local/launch-qa.sqlite3':'.local/development.sqlite3'));
const keyPath=resolve(root,'.local/vault.key');let vaultKey;try{vaultKey=await readFile(keyPath,'utf8');}catch{vaultKey=randomBytes(32).toString('base64');await writeFile(keyPath,vaultKey,{flag:'wx',mode:0o600});}
const developmentEnv={DB,VAULT_KEY_V1:process.env.VAULT_KEY_V1||vaultKey,PRIVATE_SCHEDULER_ENABLED:'true',SUPPORT_ADMIN_IDS:'local_builder'};
const pulse=setInterval(()=>import('../worker/delivery.mjs').then(({drainQueue})=>drainQueue(developmentEnv,executeNode)).catch(()=>{}),15000);pulse.unref();
const sessions=new Set(),types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
createServer(async(req,res)=>{try{
  const origin=`http://${host}:${port}`,url=new URL(req.url,origin);
  if(url.pathname==='/signin-with-chatgpt'||url.pathname==='/signout-with-chatgpt'){
    const token=randomUUID();if(url.pathname.startsWith('/signin'))sessions.add(token);
    const returnTo=url.searchParams.get('return_to')||'/app/';
    res.writeHead(302,{'Set-Cookie':`flow_dev=${url.pathname.startsWith('/signin')?token:''}; HttpOnly; SameSite=Lax; Path=/`,Location:returnTo.startsWith('/')&&!returnTo.startsWith('//')?returnTo:'/'});res.end();return;
  }
  if(url.pathname.startsWith('/api/')){
    const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(!k.startsWith('oai-authenticated-')&&typeof v==='string')headers.set(k,v);
    const token=(req.headers.cookie||'').match(/(?:^|;\s*)flow_dev=([^;]+)/)?.[1];
    if(sessions.has(token)){headers.set('oai-authenticated-user-id','local_builder');headers.set('oai-authenticated-user-email','builder@localhost.test');headers.set('oai-authenticated-user-full-name','Local Builder');}
    const request=new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:req,duplex:'half'}:{})});
    const response=await worker.fetch(request,developmentEnv,{waitUntil:p=>p.catch(()=>console.error('Local background delivery interrupted.'))});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  let path=resolve(root,'dist','.'+decodeURIComponent(url.pathname));const publicRoot=resolve(root,'dist');
  if(!path.startsWith(publicRoot+sep)&&path!==publicRoot){res.writeHead(404);res.end();return;}
  if(!extname(path))path=resolve(path,'index.html');
  try{const data=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);}catch{res.writeHead(404,{'Content-Type':'text/html'});res.end(await readFile(resolve(root,'dist/404.html')));}
}catch{res.writeHead(500);res.end('Development server error');}}).listen(port,host,()=>console.log(`Local: http://${host}:${port} (development identity simulation; local SQLite)`));
