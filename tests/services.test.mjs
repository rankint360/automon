import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAPI } from '../worker/runtime.mjs';
import { executeExternal, sealCredential, openCredential, dispatchSchedules } from '../worker/services.mjs';
import { openDatabase } from '../scripts/sqlite-adapter.mjs';
const origin='https://platform.test',key=Buffer.alloc(32,7).toString('base64');
const envFor=()=>({DB:openDatabase(),VAULT_KEY_V1:key,PRIVATE_SCHEDULER_ENABLED:'true'});
const req=(path,user='alice',method='GET',body)=>new Request(origin+path,{method,headers:{...(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.test'}:{}),...(body!==undefined?{Origin:origin,'X-Flow-Request':'1','Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
async function call(env,path,user='alice',method='GET',body){const r=await handleAPI(req(path,user,method,body),env);return {status:r.status,data:await r.json()};}
async function credential(env,provider='github',secret={token:'private-example-secret'}){const result=await call(env,'/api/credentials','alice','POST',{provider,label:'Test '+provider,secret});assert.equal(result.status,201);return result.data;}
async function seedWorkflow(env,nodes=[{id:crypto.randomUUID(),app:'manual',name:'Input',operation:'Receive input',parameters:{}}]){await call(env,'/api/state');const w={id:crypto.randomUUID(),name:'Scheduled workflow',nodes};const r=await call(env,'/api/state','alice','PUT',{expectedRevision:0,state:{profile:{name:'Tests',person:'Builder'},workflows:[w],validations:[],connections:[]}});assert.equal(r.status,200);return w;}
test('vault encrypts credentials, binds ownership and omits secrets from reads',async()=>{
 const env=envFor(),saved=await credential(env);const row=await env.DB.prepare('SELECT * FROM credentials WHERE owner_id=? AND id=?').bind('alice',saved.id).first();assert.ok(!row.ciphertext.includes('private-example-secret'));assert.equal((await openCredential(env,row)).token,'private-example-secret');await assert.rejects(()=>openCredential(env,{...row,owner_id:'bob'}));
 const own=await call(env,'/api/credentials'),other=await call(env,'/api/credentials','bob');assert.equal(own.data.credentials.length,1);assert.equal(other.data.credentials.length,0);assert.ok(!JSON.stringify(own.data).includes('private-example-secret'));assert.ok(!JSON.stringify(own.data).includes('ciphertext'));env.DB.close();
});
test('vault fails closed without a key and rejects tampering',async()=>{
 await assert.rejects(()=>sealCredential({},'a','id','github',{token:'example'}),/not configured/);
 const encrypted=await sealCredential({VAULT_KEY_V1:key},'a','id','github',{token:'example'});encrypted.ciphertext=encrypted.ciphertext.slice(0,-5)+'AAAAA';await assert.rejects(()=>openCredential({VAULT_KEY_V1:key},{...encrypted,owner_id:'a',id:'id',provider:'github'}),/cannot be decrypted/);
});
test('revocation is owned and makes a credential unavailable to execution',async()=>{
 const env=envFor(),c=await credential(env);assert.equal((await call(env,'/api/credentials/'+c.id,'bob','DELETE',{})).status,404);assert.equal((await call(env,'/api/credentials/'+c.id,'alice','DELETE',{})).status,200);await assert.rejects(()=>executeExternal(env,'alice',{app:'github',operation:'Read pull requests',credentialId:c.id,parameters:{owner:'org',repo:'repo'}},{}),/not found/);env.DB.close();
});
test('provider adapter scopes credentials, uses fixed URLs and redacts reflected tokens',async()=>{
 const env=envFor(),c=await credential(env);let observed;
 env.OUTBOUND_FETCH=async(url,options)=>{observed={url,options};return Response.json({items:[],reflected:'private-example-secret'});};
 const node={app:'github',operation:'Read pull requests',credentialId:c.id,parameters:{owner:'org',repo:'repo'}};const out=await executeExternal(env,'alice',node,{});assert.equal(observed.url,'https://api.github.com/repos/org/repo/pulls?per_page=30');assert.equal(observed.options.redirect,'manual');assert.equal(observed.options.headers.Authorization,'Bearer private-example-secret');assert.equal(out.reflected,'[REDACTED]');await assert.rejects(()=>executeExternal(env,'bob',node,{}),/not found/);env.DB.close();
});
test('connector parameters map input fields without evaluating code',async()=>{
 const env=envFor(),c=await credential(env,'slack');let sent;env.OUTBOUND_FETCH=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({ok:true,ts:'123'});};
 await executeExternal(env,'alice',{app:'slack',operation:'Send a message',credentialId:c.id,parameters:{channel:'C_TEST',text:{$path:'message'}}},{message:'Hello'});assert.equal(sent.text,'Hello');await assert.rejects(()=>executeExternal(env,'alice',{app:'slack',operation:'Send a message',credentialId:c.id,parameters:{channel:'C_TEST',text:{$path:'constructor'}}},{}),/not found/);env.DB.close();
});
test('HTTP requests need operator-approved HTTPS origins; redirects are not followed',async()=>{
 const env=envFor(),c=await credential(env,'http-request');const node={app:'http-request',operation:'GET a resource',credentialId:c.id,parameters:{url:'https://example.com/data'}};await assert.rejects(()=>executeExternal(env,'alice',node,{}),/not approved/);
 env.HTTP_ALLOWED_ORIGINS='https://example.com';env.OUTBOUND_FETCH=async()=>new Response('',{status:302,headers:{Location:'http://127.0.0.1/'}});await assert.rejects(()=>executeExternal(env,'alice',node,{}),/HTTP 302/);
 for(const url of ['http://example.com','https://127.0.0.1','https://2130706433','https://user:pass@example.com','https://[::1]']){node.parameters.url=url;await assert.rejects(()=>executeExternal(env,'alice',node,{}));}env.DB.close();
});
test('provider errors do not expose tokens or response bodies; response size is bounded',async()=>{
 const env=envFor(),c=await credential(env),node={app:'github',operation:'Read pull requests',credentialId:c.id,parameters:{owner:'org',repo:'repo'}};env.OUTBOUND_FETCH=async()=>new Response('private-example-secret provider debug',{status:401});await assert.rejects(()=>executeExternal(env,'alice',node,{}),e=>e.message==='github returned HTTP 401.');env.OUTBOUND_FETCH=async()=>new Response('x'.repeat(70000));await assert.rejects(()=>executeExternal(env,'alice',node,{}),/64 KB/);env.DB.close();
});
test('expired Google tokens refresh, rotate encryption and do not return secrets',async()=>{
 const env=envFor();env.GOOGLE_CLIENT_ID='test-client';env.GOOGLE_CLIENT_SECRET='test-secret';const c=await credential(env,'google-sheets',{access_token:'old-secret-token',refresh_token:'refresh-secret-token',expires_at:1});let requests=0;
 env.OUTBOUND_FETCH=async(url,options)=>{requests++;if(url==='https://oauth2.googleapis.com/token'){assert.equal(new URLSearchParams(options.body).get('refresh_token'),'refresh-secret-token');return Response.json({access_token:'new-secret-token',expires_in:3600});}assert.equal(options.headers.Authorization,'Bearer new-secret-token');return Response.json({values:[[1]]});};
 const out=await executeExternal(env,'alice',{app:'google-sheets',operation:'Read rows',credentialId:c.id,parameters:{spreadsheetId:'sheet',range:'A1'}},{});assert.deepEqual(out,{values:[[1]]});assert.equal(requests,2);const row=await env.DB.prepare('SELECT * FROM credentials WHERE owner_id=? AND id=?').bind('alice',c.id).first();assert.equal((await openCredential(env,row)).access_token,'new-secret-token');assert.equal(row.refresh_lock,null);env.DB.close();
});
test('OAuth is configuration-gated and state is owned, expiring and one-use',async()=>{
 const env=envFor();assert.equal((await call(env,'/api/oauth/start','alice','POST',{provider:'github',label:'GitHub'})).status,503);env.GITHUB_CLIENT_ID='client';env.GITHUB_CLIENT_SECRET='secret';
 const started=await call(env,'/api/oauth/start','alice','POST',{provider:'github',label:'GitHub'});assert.equal(started.status,200);const state=new URL(started.data.url).searchParams.get('state');env.OUTBOUND_FETCH=async()=>Response.json({access_token:'oauth-access-token'});
 let response=await handleAPI(req('/api/oauth/github/callback?state='+state+'&code=code','bob'),env);assert.equal(response.status,400);
 response=await handleAPI(req('/api/oauth/github/callback?state='+state+'&code=code','alice'),env);assert.equal(response.status,303);assert.match(response.headers.get('Location'),/connected=github/);
 assert.equal((await handleAPI(req('/api/oauth/github/callback?state='+state+'&code=code','alice'),env)).status,400);
 const next=await call(env,'/api/oauth/start','alice','POST',{provider:'github',label:'Expired'});await env.DB.prepare('UPDATE oauth_states SET expires_at=0 WHERE used=0').run();assert.equal((await handleAPI(req('/api/oauth/github/callback?state='+new URL(next.data.url).searchParams.get('state')+'&code=code','alice'),env)).status,400);env.DB.close();
});
test('schedule create/pause/resume is owned and revision checked',async()=>{
 const env=envFor(),w=await seedWorkflow(env);assert.equal((await call(env,'/api/schedules','bob','POST',{workflowId:w.id,intervalMinutes:60})).status,404);assert.equal((await call(env,'/api/schedules','alice','POST',{workflowId:w.id,intervalMinutes:15})).status,400);
 const c=await call(env,'/api/schedules','alice','POST',{workflowId:w.id,intervalMinutes:60,input:{n:1}});assert.equal(c.status,201);assert.equal((await call(env,'/api/schedules','bob')).data.schedules.length,0);
 assert.equal((await call(env,'/api/schedules/'+c.data.id,'alice','PATCH',{enabled:false,revision:1})).status,200);assert.equal((await call(env,'/api/schedules/'+c.data.id,'alice','PATCH',{enabled:true,revision:1})).status,409);assert.equal((await call(env,'/api/schedules/'+c.data.id,'alice','PATCH',{enabled:true,revision:2})).status,200);env.DB.close();
});
test('dispatcher claims due slots once, persists fires and coalesces missed intervals',async()=>{
 const env=envFor(),w=await seedWorkflow(env);const c=await call(env,'/api/schedules','alice','POST',{workflowId:w.id,intervalMinutes:60});const due=Date.now()-5*3600000;await env.DB.prepare('UPDATE schedules SET next_run=?').bind(due).run();let keys=[];
 const execute=async(db,user,workflow,body,key)=>{keys.push(key);assert.equal(user.id,'alice');return {id:'execution-one',status:'succeeded',error:null};};
 const tick=await dispatchSchedules(env,execute);assert.equal(tick.completed,1);await dispatchSchedules(env,execute);assert.equal(keys.length,1);const row=await env.DB.prepare('SELECT * FROM schedules WHERE owner_id=? AND id=?').bind('alice',c.data.id).first();assert.ok(row.next_run>Date.now());assert.equal(row.lease_token,null);assert.equal((await env.DB.prepare('SELECT count(*) AS n FROM schedule_fires').first()).n,1);env.DB.close();
});
test('active leases and paused schedules are not dispatched; disabled shared writer fails closed',async()=>{
 const env=envFor(),w=await seedWorkflow(env);await call(env,'/api/schedules','alice','POST',{workflowId:w.id,intervalMinutes:60});await env.DB.prepare('UPDATE schedules SET next_run=0,lease_until=?').bind(Date.now()+60000).run();let calls=0;await dispatchSchedules(env,async()=>{calls++;});assert.equal(calls,0);await env.DB.prepare('UPDATE schedules SET lease_until=0,enabled=0').run();await dispatchSchedules(env,async()=>{calls++;});assert.equal(calls,0);env.PRIVATE_SCHEDULER_ENABLED='false';assert.equal((await call(env,'/api/internal/scheduler/tick',null,'POST',{})).status,503);env.DB.close();
});
test('shared private tick executes a real persisted workflow and records a heartbeat',async()=>{
 const env=envFor(),w=await seedWorkflow(env);await call(env,'/api/schedules','alice','POST',{workflowId:w.id,intervalMinutes:60,input:{hello:'world'}});await env.DB.prepare('UPDATE schedules SET next_run=?').bind(Date.now()-1000).run();const result=await call(env,'/api/internal/scheduler/tick',null,'POST',{});assert.equal(result.status,200);assert.equal(result.data.completed,1);const runs=await call(env,'/api/runs');assert.equal(runs.data.runs[0].status,'succeeded');const status=await call(env,'/api/internal/scheduler/status',null);assert.equal(status.data.lastTick.id,result.data.tickId);env.DB.close();
});
const contracts=[
 ['google-sheets','Read rows',{spreadsheetId:'sheet',range:'A1'},'GET','sheets.googleapis.com'],
 ['google-sheets','Append a row',{spreadsheetId:'sheet',range:'A1',values:[[1]]},'POST','sheets.googleapis.com'],
 ['google-sheets','Update a row',{spreadsheetId:'sheet',range:'A1',values:[[1]]},'PUT','sheets.googleapis.com'],
 ['slack','Send a message',{channel:'C',text:'Hello'},'POST','slack.com'],
 ['slack','Find a channel',{},'GET','slack.com'],
 ['slack','Read messages',{channel:'C'},'GET','slack.com'],
 ['openai','Generate a response',{model:'configured-model',input:'Hello'},'POST','api.openai.com'],
 ['openai','Classify text',{model:'configured-model',input:'Hello'},'POST','api.openai.com'],
 ['openai','Summarize content',{model:'configured-model',input:'Hello'},'POST','api.openai.com'],
 ['gmail','Read a message',{messageId:'message'},'GET','gmail.googleapis.com'],
 ['gmail','Prepare a reply',{raw:'bWltZSBtZXNzYWdl'},'POST','gmail.googleapis.com'],
 ['gmail','Add a label',{messageId:'message',labelIds:['label']},'POST','gmail.googleapis.com'],
 ['notion','Find a page',{pageId:'page'},'GET','api.notion.com'],
 ['notion','Create a page',{page:{parent:{page_id:'parent'},properties:{}}},'POST','api.notion.com'],
 ['notion','Update a database item',{pageId:'page',properties:{}},'PATCH','api.notion.com'],
 ['airtable','Read records',{baseId:'base',table:'table'},'GET','api.airtable.com'],
 ['airtable','Create a record',{baseId:'base',table:'table',fields:{name:'A'}},'POST','api.airtable.com'],
 ['airtable','Update a record',{baseId:'base',table:'table',recordId:'record',fields:{name:'A'}},'PATCH','api.airtable.com'],
 ['github','Read an issue',{owner:'org',repo:'repo',number:'1'},'GET','api.github.com'],
 ['github','Create an issue',{owner:'org',repo:'repo',title:'Title'},'POST','api.github.com'],
 ['github','Read pull requests',{owner:'org',repo:'repo'},'GET','api.github.com'],
 ['telegram','Send a message',{chatId:'1',text:'Hello'},'POST','api.telegram.org'],
 ['telegram','Send a document',{chatId:'1',document:'https://example.com/document.pdf'},'POST','api.telegram.org'],
 ['telegram','Receive an update',{},'POST','api.telegram.org'],
 ['postgres','Select records',{table:'records'},'GET','demo.supabase.co'],
 ['postgres','Insert a record',{table:'records',record:{name:'A'}},'POST','demo.supabase.co'],
 ['postgres','Update a record',{table:'records',filters:{id:1},record:{name:'A'}},'PATCH','demo.supabase.co'],
 ['http-request','GET a resource',{url:'https://example.com/data'},'GET','example.com'],
 ['http-request','POST a payload',{url:'https://example.com/data',payload:{hello:'world'}},'POST','example.com'],
 ['http-request','Set request headers',{url:'https://example.com/data',headers:{'X-Example':'value'}},'GET','example.com'],
 ['google-drive','Find a file',{},'GET','www.googleapis.com'],
 ['google-drive','Upload a file',{name:'test.txt',content:'Hello'},'POST','www.googleapis.com'],
 ['google-drive','Download a file',{fileId:'file'},'GET','www.googleapis.com']
];
for(const [provider,operation,parameters,method,host]of contracts)test('adapter contract: '+provider+' / '+operation,async()=>{
 const env=envFor(),secret=provider==='telegram'?{token:'123456:demoToken'}:provider==='postgres'?{token:'example-token',base_url:'https://demo.supabase.co'}:{token:'example-token'};env.HTTP_ALLOWED_ORIGINS='https://example.com';const c=await credential(env,provider,secret);let calls=0;
 env.OUTBOUND_FETCH=async(url,options)=>{calls++;assert.equal(new URL(url).hostname,host);assert.equal(options.method,method);assert.equal(options.redirect,'manual');assert.ok(options.signal);if(provider==='gmail'&&operation==='Prepare a reply')assert.ok(url.endsWith('/drafts'));if(provider==='openai')assert.equal(JSON.parse(options.body).store,false);return Response.json({ok:true,output:[{content:[{type:'output_text',text:'Result'}]}]});};
 await executeExternal(env,'alice',{app:provider,operation,credentialId:c.id,parameters},{});assert.equal(calls,1);env.DB.close();
});
test('PostgREST updates require a filter and HTTP headers cannot override authorization',async()=>{
 const env=envFor(),pg=await credential(env,'postgres',{token:'example-token',base_url:'https://demo.supabase.co'});await assert.rejects(()=>executeExternal(env,'alice',{app:'postgres',operation:'Update a record',credentialId:pg.id,parameters:{table:'records',record:{name:'A'}}},{}),/require a filter/);
 const http=await credential(env,'http-request');env.HTTP_ALLOWED_ORIGINS='https://example.com';await assert.rejects(()=>executeExternal(env,'alice',{app:'http-request',operation:'Set request headers',credentialId:http.id,parameters:{url:'https://example.com',headers:{Authorization:'injected'}}},{}),/not allowed/);env.DB.close();
});
