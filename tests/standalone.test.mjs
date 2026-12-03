import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from 'jose';
import { createStandalone, verifiedIdentity } from '../worker/standalone.mjs';
import { openDatabase } from '../scripts/sqlite-adapter.mjs';
const origin='https://taskento.com',issuer='https://taskento-test.cloudflareaccess.com';
const base={PUBLIC_ORIGIN:origin,ACCESS_ISSUER:issuer,ACCESS_AUD:'test-audience'};
const {privateKey,publicKey}=await generateKeyPair('RS256');
const jwk=await exportJWK(publicKey);jwk.kid='one';jwk.alg='RS256';
const keys=createLocalJWKSet({keys:[jwk]});
async function token(claims={},options={}){return new SignJWT({sub:'human-user',email:'owner@example.test',type:'app',...claims}).setProtectedHeader({alg:'RS256',kid:'one'}).setIssuer(options.issuer||issuer).setAudience(options.audience||base.ACCESS_AUD).setIssuedAt().setExpirationTime(options.expiration||'1h').sign(privateKey);}
const request=(path,headers={},options={})=>new Request(origin+path,{...options,headers});
test('independent identity verifies RSA signature and namespaces the stable subject',async()=>{
 const jwt=await token();const user=await verifiedIdentity(request('/api/me',{'Cf-Access-Jwt-Assertion':jwt}),base,keys);assert.match(user.id,/^access_[0-9a-f]{64}$/);assert.equal(user.email,'owner@example.test');
 const renamed=await verifiedIdentity(request('/api/me',{'Cf-Access-Jwt-Assertion':await token({email:'changed@example.test'})}),base,keys);assert.equal(user.id,renamed.id);
});
test('independent identity rejects wrong issuer/audience, expiry, service identity and tampering',async()=>{
 for(const jwt of [await token({}, {issuer:'https://other.cloudflareaccess.com'}),await token({}, {audience:'wrong'}),await token({}, {expiration:'1m ago'}),await token({type:'service'}),await token({email:null})])await assert.rejects(()=>verifiedIdentity(request('/api/me',{'Cf-Access-Jwt-Assertion':jwt}),base,keys));
 const jwt=await token(),parts=jwt.split('.');parts[1]=btoa(JSON.stringify({sub:'attacker',email:'bad@example.test'}));await assert.rejects(()=>verifiedIdentity(request('/api/me',{'Cf-Access-Jwt-Assertion':parts.join('.')}),base,keys));
});
test('spoofed Sites identity and missing Access tokens never authenticate',async()=>{
 const DB=openDatabase();try{const app=createStandalone();const res=await app.fetch(request('/api/me',{'oai-authenticated-user-id':'victim','oai-authenticated-user-email':'victim@example.test'}),{...base,DB});assert.equal((await res.json()).user,null);assert.equal((await app.fetch(request('/api/state',{'oai-authenticated-user-id':'victim'}),{...base,DB})).status,401);}finally{DB.close();}
});
test('verified independent accounts use owned database storage and reject CSRF',async()=>{
 const DB=openDatabase(),app=createStandalone((r,e)=>verifiedIdentity(r,e,keys));try{
 const jwt=await token(),headers={'Cf-Access-Jwt-Assertion':jwt,'oai-authenticated-user-id':'victim'};
 const me=await (await app.fetch(request('/api/me',headers),{...base,DB})).json();assert.equal(me.authentication,'cloudflare-access');assert.notEqual(me.user.id,'victim');
 const response=await app.fetch(request('/api/state',headers),{...base,DB});assert.equal(response.status,200);
 const s=await response.json();const body={expectedRevision:s.revision,state:s.state};
 assert.equal((await app.fetch(request('/api/state',{...headers,'Content-Type':'application/json',Origin:'https://evil.test','X-Flow-Request':'1'},{method:'PUT',body:JSON.stringify(body)}),{...base,DB})).status,403);
 assert.equal((await app.fetch(request('/api/state',{...headers,'Content-Type':'application/json',Origin:origin,'X-Flow-Request':'1'},{method:'PUT',body:JSON.stringify(body)}),{...base,DB})).status,200);
 }finally{DB.close();}
});
test('public cron HTTP ingress stays closed and webhook ingress is opt-in',async()=>{
 const app=createStandalone();assert.equal((await app.fetch(request('/api/internal/scheduler/tick',{}, {method:'POST'}),base)).status,404);assert.equal((await app.fetch(request('/api/hooks/example',{}, {method:'POST'}),base)).status,404);
 assert.equal((await app.fetch(new Request('https://alternate.workers.dev/api/me'),base)).status,421);assert.equal((await app.fetch(request('/api/me'),{})).status,503);
});
test('login requires verified identity and refuses an external return URL',async()=>{
 const app=createStandalone(async()=>({id:'test',email:'test@example.test',name:'test'}));const res=await app.fetch(request('/auth/login?return_to=https://evil.test/'),base);assert.equal(res.headers.get('Location'),origin+'/app/');assert.equal((await createStandalone().fetch(request('/auth/login'),base)).status,401);
});
test('native cron drains durable queues, writes heartbeat and is disabled by default',async()=>{
 const DB=openDatabase();try{const tasks=[],ctx={waitUntil:p=>tasks.push(p)},app=createStandalone();await app.scheduled({}, {...base,DB},ctx);assert.equal(tasks.length,0);await app.scheduled({}, {...base,DB,SCHEDULER_ENABLED:'true'},ctx);await Promise.all(tasks);assert.equal((await DB.prepare('SELECT count(*) AS n FROM scheduler_ticks').first()).n,1);}finally{DB.close();}
});
test('verified workflow save and native cron execute a durable scheduled run with account isolation',async()=>{
 const DB=openDatabase(),app=createStandalone((r,e)=>verifiedIdentity(r,e,keys)),env={...base,DB,SCHEDULER_ENABLED:'true'};
 const jwt=await token(),headers={'Cf-Access-Jwt-Assertion':jwt,Origin:origin,'X-Flow-Request':'1','Content-Type':'application/json'};
 const call=async(path,method='GET',body)=>{const r=await app.fetch(request(path,headers,{method,...(body?{body:JSON.stringify(body)}:{})}),env);assert.ok(r.ok,await r.clone().text());return r.json();};
 try{
  const s=await call('/api/state'),id=crypto.randomUUID();s.state.workflows.push({id,name:'Independent scheduled run',updated:new Date().toISOString(),nodes:[{id:crypto.randomUUID(),name:'Input',app:'manual',operation:'Receive input',parameters:{}},{id:crypto.randomUUID(),name:'Map',app:'set-fields',operation:'Set fields',parameters:{fields:{done:true}}}]});
  await call('/api/state','PUT',{expectedRevision:s.revision,state:s.state});
  await call('/api/schedules','POST',{workflowId:id,intervalMinutes:60,input:{hello:'taskento'}});await DB.prepare('UPDATE schedules SET next_run=0').run();
  const tasks=[];await app.scheduled({},env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);
  const runs=await call('/api/runs');assert.equal(runs.runs[0].status,'succeeded');
  const detail=await call('/api/runs/'+runs.runs[0].id);assert.equal(detail.output.done,true);
  const other=await app.fetch(request('/api/runs',{'Cf-Access-Jwt-Assertion':await token({sub:'other-user'})}),env);assert.equal((await other.json()).runs.length,0);
 }finally{DB.close();}
});
