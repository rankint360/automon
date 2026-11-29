import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker,{handleAPI,executeNode} from '../worker/runtime.mjs';
import {drainQueue,enqueueWorkflow} from '../worker/delivery.mjs';
import {openDatabase} from '../scripts/sqlite-adapter.mjs';
const origin='https://platform.test',key=Buffer.alloc(32,8).toString('base64');
const envFor=()=>({DB:openDatabase(),VAULT_KEY_V1:key,PRIVATE_SCHEDULER_ENABLED:'true'});
function req(path,user='alice',method='GET',body,extra={}){return new Request(origin+path,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin,'X-Flow-Request':'1'}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
async function call(env,path,user='alice',method='GET',body,headers){const r=await handleAPI(req(path,user,method,body,headers),env);return {status:r.status,data:await r.json()};}
const node=(app='manual',operation='Receive input',parameters={})=>({id:crypto.randomUUID(),app,operation,parameters,name:app});
async function seed(env,nodes=[node()],owner='alice'){
 await call(env,'/api/state',owner);const state=await call(env,'/api/state',owner),w={id:crypto.randomUUID(),name:'Delivery test',nodes};
 const saved=await call(env,'/api/state',owner,'PUT',{expectedRevision:state.data.revision,state:{...state.data.state,workflows:[...state.data.state.workflows,w]}});assert.equal(saved.status,200);return w;
}
async function enqueue(env,w,input={},owner='alice',requestKey=crypto.randomUUID()){
 const result=await call(env,'/api/workflows/'+w.id+'/enqueue',owner,'POST',{input},{'Idempotency-Key':requestKey});assert.equal(result.status,202,JSON.stringify(result));return result.data.id;
}
async function detail(env,id,owner='alice'){return (await call(env,'/api/runs/'+id,owner)).data;}
async function job(env,id){return env.DB.prepare('SELECT * FROM queue_jobs WHERE owner_id=? AND id=?').bind('alice',id).first();}
const drain=env=>drainQueue(env,executeNode);
async function due(env,id){await env.DB.prepare('UPDATE queue_jobs SET available_at=0 WHERE id=?').bind(id).run();}
async function github(env,operation='Read pull requests'){
 const c=await call(env,'/api/credentials','alice','POST',{provider:'github',label:'Mock only',secret:{token:'private-mock-token'}});assert.equal(c.status,201);
 return {...node('github',operation,{owner:'org',repo:'repo',title:'Test'}),credentialId:c.data.id};
}
async function hook(env,w){const h=await call(env,'/api/webhooks','alice','POST',{workflowId:w.id,label:'Test hook'});assert.equal(h.status,201);return h.data;}
async function enable(env,h){assert.equal((await call(env,'/api/webhooks/'+h.id,'alice','PATCH',{enabled:true,revision:0})).status,200);}
async function signed(h,input={},event=crypto.randomUUID(),timestamp=String(Math.floor(Date.now()/1000)),raw=JSON.stringify(input)){
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(h.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const digest=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(timestamp+'.'+event+'.'+raw));const sig=Buffer.from(digest).toString('hex');
 return new Request(origin+h.path,{method:'POST',headers:{'Content-Type':'application/json','X-Flow-Timestamp':timestamp,'X-Flow-Event-Id':event,'X-Flow-Signature':'sha256='+sig},body:raw});
}
test('durable enqueue is account scoped, idempotent and snapshots workflow input/config',async()=>{
 const e=envFor(),w=await seed(e),id=await enqueue(e,w,{a:1},'alice','stable');
 assert.equal(await enqueue(e,w,{a:1},'alice','stable'),id);
 assert.equal((await call(e,'/api/workflows/'+w.id+'/enqueue','alice','POST',{input:{a:2}},{'Idempotency-Key':'stable'})).status,409);
 assert.equal((await call(e,'/api/workflows/'+w.id+'/enqueue','bob','POST',{input:{}},{'Idempotency-Key':'other'})).status,404);
 assert.equal((await call(e,'/api/runs/'+id+'/queue','bob')).status,404);
 await e.DB.prepare('DELETE FROM workflows WHERE owner_id=? AND id=?').bind('alice',w.id).run();await drain(e);const run=await detail(e,id);assert.equal(run.status,'succeeded');assert.deepEqual(run.output,{a:1});assert.equal(run.steps.length,1);e.DB.close();
});
test('queue survives database reopen without a browser or live request',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'automon-queue-'));try{const path=join(dir,'test.sqlite'),e={...envFor(),DB:openDatabase(path)};const w=await seed(e),id=await enqueue(e,w,{persisted:true});e.DB.close();e.DB=openDatabase(path);await drain(e);assert.equal((await detail(e,id)).status,'succeeded');e.DB.close();}finally{await rm(dir,{recursive:true,force:true});}
});
test('concurrent delivery workers claim a job only once and active leases block competitors',async()=>{
 const e=envFor(),n=await github(e),w=await seed(e,[n]);let calls=0;e.OUTBOUND_FETCH=async()=>{calls++;return Response.json([]);};const id=await enqueue(e,w);await Promise.all([drain(e),drain(e)]);assert.equal(calls,1);assert.equal((await detail(e,id)).status,'succeeded');assert.equal((await job(e,id)).deliveries,1);e.DB.close();
});
test('safe transient retries back off and resume after saved steps without replay',async()=>{
 const e=envFor(),n=await github(e),w=await seed(e,[node(),n,node('set-fields','Set fields',{fields:{done:true}})]);let calls=0;e.OUTBOUND_FETCH=async()=>++calls<3?Response.json({}, {status:503}):Response.json({read:true});
 const id=await enqueue(e,w,{data:1});await drain(e);let j=await job(e,id);assert.equal(j.status,'retry_wait');assert.equal(j.next_step,1);assert.ok(j.available_at>Date.now()+28000);
 assert.equal((await drain(e)).claimed,0);await due(e,id);await drain(e);assert.equal((await job(e,id)).attempts,2);await due(e,id);await drain(e);
 const run=await detail(e,id);assert.equal(run.status,'succeeded');assert.deepEqual(run.output,{done:true});assert.equal(run.steps.length,3);assert.equal(calls,3);const q=await call(e,'/api/runs/'+id+'/queue');assert.equal(q.data.attemptHistory.length,3);e.DB.close();
});
test('retry exhaustion is terminal; explicit manual retry resumes the failed step',async()=>{
 const e=envFor(),n=await github(e),w=await seed(e,[node(),n]);let calls=0;e.OUTBOUND_FETCH=async()=>{calls++;return Response.json({}, {status:503});};const id=await enqueue(e,w);
 for(let i=0;i<3;i++){await due(e,id);await drain(e);}assert.equal(calls,3);assert.equal((await detail(e,id)).status,'failed');await drain(e);assert.equal(calls,3);
 e.OUTBOUND_FETCH=async()=>{calls++;return Response.json({ok:true});};assert.equal((await call(e,'/api/runs/'+id+'/retry','bob','POST',{})).status,409);assert.equal((await call(e,'/api/runs/'+id+'/retry','alice','POST',{})).status,202);await drain(e);assert.equal((await detail(e,id)).status,'succeeded');assert.equal((await detail(e,id)).steps.length,2);e.DB.close();
});
test('permanent provider errors fail without automatic retry',async()=>{
 const e=envFor(),n=await github(e),w=await seed(e,[n]);e.OUTBOUND_FETCH=async()=>Response.json({secret:'private-mock-token'},{status:403});const id=await enqueue(e,w);await drain(e);const run=await detail(e,id);assert.equal(run.status,'failed');assert.ok(!JSON.stringify(run).includes('private-mock-token'));assert.equal((await drain(e)).claimed,0);e.DB.close();
});
test('uncertain external writes require review and cannot be automatically or manually retried',async()=>{
 for(const failure of ['network','500','large']){const e=envFor(),n=await github(e,'Create an issue'),w=await seed(e,[n]);let calls=0;e.OUTBOUND_FETCH=async()=>{calls++;if(failure==='network')throw Error('network');return failure==='large'?new Response('x'.repeat(70000)):Response.json({}, {status:500});};const id=await enqueue(e,w);await drain(e);assert.equal((await detail(e,id)).status,'needs_review');await due(e,id);await drain(e);assert.equal(calls,1);assert.equal((await call(e,'/api/runs/'+id+'/retry','alice','POST',{})).status,409);e.DB.close();}
});
test('cancel before delivery prevents every step and respects account ownership',async()=>{
 const e=envFor(),w=await seed(e),id=await enqueue(e,w);assert.equal((await call(e,'/api/runs/'+id+'/cancel','bob','POST',{})).status,404);assert.equal((await call(e,'/api/runs/'+id+'/cancel','alice','POST',{})).status,200);await drain(e);const run=await detail(e,id);assert.equal(run.status,'cancelled');assert.equal(run.steps.length,0);assert.equal((await call(e,'/api/runs/'+id+'/retry','alice','POST',{})).status,409);e.DB.close();
});
test('cancel during an external action checkpoints its result but never starts a later step',async()=>{
 const e=envFor(),n=await github(e,'Create an issue'),w=await seed(e,[n,{...n,id:crypto.randomUUID()}]);let release,started;const reached=new Promise(r=>started=r);e.OUTBOUND_FETCH=()=>new Promise(r=>{release=()=>r(Response.json({id:1}));started();});const id=await enqueue(e,w),worker=drain(e);await reached;await call(e,'/api/runs/'+id+'/cancel','alice','POST',{});release();await worker;const run=await detail(e,id);assert.equal(run.status,'cancelled');assert.equal(run.steps.length,1);assert.match(run.error,/not rolled back/);e.DB.close();
});
test('expired unsafe lease enters review; safe lease retries with backoff',async()=>{
 for(const safe of [0,1]){const e=envFor(),w=await seed(e),id=await enqueue(e,w);await e.DB.prepare("UPDATE queue_jobs SET status='running',active_step=0,active_safe=?,lease_until=1,lease_token='old' WHERE id=?").bind(safe,id).run();await drain(e);assert.equal((await job(e,id)).status,safe?'retry_wait':'needs_review');if(safe){await due(e,id);await drain(e);assert.equal((await detail(e,id)).status,'succeeded');}e.DB.close();}
});
test('lease fencing rejects a stale worker checkpoint after a provider call',async()=>{
 const e=envFor(),n=await github(e,'Create an issue'),w=await seed(e,[n]);let release,started;const reached=new Promise(r=>started=r);e.OUTBOUND_FETCH=()=>new Promise(r=>{release=()=>r(Response.json({id:1}));started();});const id=await enqueue(e,w),pending=drain(e);await reached;await e.DB.prepare("UPDATE queue_jobs SET lease_token='replacement',lease_until=1 WHERE id=?").bind(id).run();release();await pending;assert.equal((await detail(e,id)).steps.length,0);await drain(e);assert.equal((await detail(e,id)).status,'needs_review');e.DB.close();
});
test('crash between external effect and checkpoint does not replay the write',async()=>{
 const e=envFor(),n=await github(e,'Create an issue'),w=await seed(e,[n]);let calls=0;e.OUTBOUND_FETCH=async()=>{calls++;return Response.json({id:1});};const id=await enqueue(e,w),batch=e.DB.batch.bind(e.DB);e.DB.batch=async queries=>{if(queries.some(q=>q.sql.startsWith('INSERT INTO execution_steps')))throw Error('simulated crash');return batch(queries);};await drain(e);e.DB.batch=batch;assert.equal((await job(e,id)).status,'running');await e.DB.prepare('UPDATE queue_jobs SET lease_until=1 WHERE id=?').bind(id).run();await drain(e);assert.equal((await detail(e,id)).status,'needs_review');assert.equal(calls,1);e.DB.close();
});
test('legacy stale-run inspection does not overwrite queue recovery state',async()=>{
 const e=envFor(),w=await seed(e),id=await enqueue(e,w);await e.DB.prepare("UPDATE executions SET status='running',started_at='2000-01-01T00:00:00Z' WHERE id=?").bind(id).run();await e.DB.prepare("UPDATE queue_jobs SET status='running',lease_until=? WHERE id=?").bind(Date.now()+180000,id).run();assert.equal((await detail(e,id)).status,'running');await call(e,'/api/runs');assert.equal((await detail(e,id)).status,'running');e.DB.close();
});
test('signed webhooks enqueue once, preserve JSON input and bind event IDs to exact bytes',async()=>{
 const e=envFor(),w=await seed(e,[node('webhook','Receive a request')]),h=await hook(e,w);assert.equal(h.enabled,false);assert.equal((await handleAPI(await signed(h),e)).status,404);await enable(e,h);
 const event='event-1',input={hello:'world'},r=await handleAPI(await signed(h,input,event),e),accepted=await r.json();assert.equal(r.status,202);
 const duplicate=await handleAPI(await signed(h,input,event),e);assert.equal((await duplicate.json()).id,accepted.id);
 const altered=await handleAPI(await signed(h,input,event,undefined,'{ "hello": "world" }'),e);assert.equal(altered.status,409);
 await drain(e);assert.deepEqual((await detail(e,accepted.id)).output,input);
 const list=await call(e,'/api/webhooks');assert.ok(!JSON.stringify(list.data).includes(h.secret));assert.ok(!JSON.stringify(list.data).includes('ciphertext'));assert.equal((await call(e,'/api/webhooks','bob')).data.webhooks.length,0);e.DB.close();
});
test('webhooks reject missing/bad/expired signatures, invalid bodies, disabled endpoints and account edits',async()=>{
 const e=envFor(),w=await seed(e),h=await hook(e,w);await enable(e,h);
 assert.equal((await handleAPI(new Request(origin+h.path,{method:'POST',body:'{}'}),e)).status,401);
 assert.equal((await handleAPI(await signed({...h,secret:'wrong'}),e)).status,401);
 assert.equal((await handleAPI(await signed(h,{},'old',String(Math.floor(Date.now()/1000)-1000)),e)).status,401);
 assert.equal((await handleAPI(await signed(h,{},'bad',undefined,'{bad}'),e)).status,400);
 assert.equal((await handleAPI(await signed(h,{},'unsafe',undefined,'{"__proto__":{}}'),e)).status,400);
 assert.equal((await handleAPI(await signed(h,{},'large',undefined,JSON.stringify({data:'x'.repeat(65536)})),e)).status,413);
 assert.equal((await call(e,'/api/webhooks/'+h.id,'bob','PATCH',{enabled:false,revision:1})).status,409);
 assert.equal((await call(e,'/api/webhooks/'+h.id,'alice','PATCH',{enabled:false,revision:0})).status,409);
 assert.equal((await call(e,'/api/webhooks/'+h.id,'alice','PATCH',{enabled:false,revision:1})).status,200);
 assert.equal((await handleAPI(await signed(h),e)).status,404);e.DB.close();
});
test('concurrent webhook redeliveries produce one persisted event and execution',async()=>{
 const e=envFor(),w=await seed(e),h=await hook(e,w);await enable(e,h);const requests=await Promise.all([signed(h,{a:1},'same'),signed(h,{a:1},'same')]);const responses=await Promise.all(requests.map(r=>handleAPI(r,e)));assert.ok(responses.every(r=>r.status===202));const values=await Promise.all(responses.map(r=>r.json()));assert.equal(values[0].id,values[1].id);assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM webhook_events').first()).n,1);e.DB.close();
});
test('queue and webhook management reject anonymous and cross-origin callers',async()=>{
 const e=envFor();for(const path of ['/api/webhooks','/api/queue/process','/api/runs/job/cancel']){assert.equal((await call(e,path,null,path.endsWith('webhooks')?'GET':'POST',path.endsWith('webhooks')?undefined:{})).status,401);assert.equal((await call(e,path,'alice','POST',{}, {Origin:'https://evil.test'})).status,403);}e.DB.close();
});
test('background acceleration uses waitUntil; durable queue remains recoverable without it',async()=>{
 const e=envFor(),w=await seed(e);let pending;const r=await worker.fetch(req('/api/workflows/'+w.id+'/enqueue','alice','POST',{input:{fast:true}},{'Idempotency-Key':'fast'}),e,{waitUntil:p=>pending=p});assert.equal(r.status,202);const {id}=await r.json();await pending;assert.equal((await detail(e,id)).status,'succeeded');e.DB.close();
});
test('private scheduler pulse drains earlier queue jobs even with no due schedules',async()=>{
 const e=envFor(),w=await seed(e),id=await enqueue(e,w);assert.equal((await call(e,'/api/internal/scheduler/tick',null,'POST',{})).status,200);assert.equal((await detail(e,id)).status,'succeeded');e.PRIVATE_SCHEDULER_ENABLED='false';assert.equal((await call(e,'/api/internal/scheduler/tick',null,'POST',{})).status,503);e.DB.close();
});
test('pending queue capacity remains bounded under concurrent enqueue',async()=>{
 const e=envFor(),w=await seed(e);for(let i=0;i<99;i++)await enqueueWorkflow(e,{id:'alice'},w.id,{input:{}},'capacity_'+i);
 const results=await Promise.allSettled([100,101].map(i=>enqueueWorkflow(e,{id:'alice'},w.id,{input:{}},'capacity_'+i)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.code,'QUEUE_FULL');assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM queue_jobs').first()).n,100);e.DB.close();
});
test('owner queue processing cannot dispatch another account and cancellation stops retry wait',async()=>{
 const e=envFor(),n=await github(e),w=await seed(e,[n]);let calls=0;e.OUTBOUND_FETCH=async()=>{calls++;return Response.json({}, {status:503});};const id=await enqueue(e,w);
 assert.equal((await call(e,'/api/queue/process','bob','POST',{})).data.claimed,0);assert.equal(calls,0);await drain(e);assert.equal((await job(e,id)).status,'retry_wait');await call(e,'/api/runs/'+id+'/cancel','alice','POST',{});await due(e,id);await drain(e);assert.equal(calls,1);assert.equal((await detail(e,id)).status,'cancelled');e.DB.close();
});
test('normal management writes do not erase the independent webhook rate bucket',async()=>{
 const e=envFor(),w=await seed(e),h=await hook(e,w);await enable(e,h);const bucket='hook:'+Math.floor(Date.now()/60000);await e.DB.prepare('INSERT INTO rate_limits(owner_id,bucket,used) VALUES(?,?,60)').bind('alice',bucket).run();
 await call(e,'/api/queue/process','alice','POST',{});assert.equal((await handleAPI(await signed(h),e)).status,429);assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM webhook_events').first()).n,0);e.DB.close();
});
