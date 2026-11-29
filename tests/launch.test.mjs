import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAPI,executeNode,executeWorkflow} from '../worker/runtime.mjs';
import {conditionMatches,validateCondition} from '../worker/conditions.mjs';
import {cleanupHistory} from '../worker/launch.mjs';
import {drainQueue} from '../worker/delivery.mjs';
import {openDatabase} from '../scripts/sqlite-adapter.mjs';
const origin='https://launch.test';
const envFor=()=>({DB:openDatabase(),VAULT_KEY_V1:Buffer.alloc(32,9).toString('base64'),PRIVATE_SCHEDULER_ENABLED:'true',SUPPORT_ADMIN_IDS:'operator'});
function req(path,user='alice',method='GET',body,headers={}){return new Request(origin+path,{method,headers:{...(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@test.example'}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin,'X-Flow-Request':'1'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
async function call(env,path,user='alice',method='GET',body,headers){const r=await handleAPI(req(path,user,method,body,headers),env);return {status:r.status,data:await r.json()};}
const node=(parameters={},when)=>({id:crypto.randomUUID(),app:'set-fields',name:'Set',operation:'Set fields',parameters,when});
async function seed(e,user='alice',nodes=[node({fields:{done:true}})]){const fresh=await call(e,'/api/state',user);const w={id:crypto.randomUUID(),name:'Launch test',nodes};const r=await call(e,'/api/state',user,'PUT',{expectedRevision:fresh.data.revision,state:{...fresh.data.state,workflows:[...fresh.data.state.workflows,w]}});assert.equal(r.status,200,JSON.stringify(r));return w;}
async function queue(e,w,input={},user='alice'){const r=await call(e,'/api/workflows/'+w.id+'/enqueue',user,'POST',{input},{'Idempotency-Key':crypto.randomUUID()});assert.equal(r.status,202);return r.data.id;}
async function credential(e){const r=await call(e,'/api/credentials','alice','POST',{provider:'github',label:'Mock',secret:{token:'never-export-this-secret'}});assert.equal(r.status,201);return r.data.id;}
async function ticket(e,user='alice',key=crypto.randomUUID(),body={subject:'A question',message:'Help with a workflow'}){return call(e,'/api/support',user,'POST',body,{'Idempotency-Key':key});}
test('conditional guards support both branches, missing paths, null and strict numeric comparisons',()=>{
 assert.equal(conditionMatches({path:'active',operator:'equals',value:true},{active:true}),true);assert.equal(conditionMatches({path:'active',operator:'not_equals',value:true},{active:false}),true);
 assert.equal(conditionMatches({path:'missing',operator:'not_equals',value:true},{}),false);assert.equal(conditionMatches({path:'a',operator:'exists'},{a:null}),true);assert.equal(conditionMatches({path:'a',operator:'not_exists'},{}),true);
 assert.equal(conditionMatches({path:'n',operator:'greater_than',value:3},{n:4}),true);assert.equal(conditionMatches({path:'n',operator:'less_than',value:3},{n:'2'}),false);
 for(const c of [{path:'__proto__.x',operator:'exists'},{path:'a',operator:'eval',value:true},{path:'a',operator:'equals'},{path:'a',operator:'greater_than',value:'1'}])assert.throws(()=>validateCondition(c));
});
test('conditions persist through save, export and queued execution; skipped writes do not call providers',async()=>{
 const e=envFor(),write={id:crypto.randomUUID(),app:'github',name:'Should skip',operation:'Create an issue',parameters:{},when:{path:'allowed',operator:'equals',value:true}},w=await seed(e,'alice',[write,node({fields:{done:true}})]);let outbound=0;e.OUTBOUND_FETCH=()=>{outbound++;throw Error('Should not call');};
 const backup=await call(e,'/api/account/export');assert.deepEqual(backup.data.workspace.workflows[0].nodes[0].when,write.when);const id=await queue(e,w,{allowed:false});await drainQueue(e,executeNode);const run=await call(e,'/api/runs/'+id);assert.equal(run.data.status,'succeeded');assert.equal(run.data.steps[0].status,'skipped');assert.equal(outbound,0);e.DB.close();
});
test('legacy engine also skips conditions and still enforces aggregate data limits',()=>{
 const w={nodes:[node({fields:{good:true}},{path:'go',operator:'equals',value:true}),node({fields:{fallback:true}},{path:'go',operator:'equals',value:false})]};const r=executeWorkflow(w,{go:false});assert.equal(r.steps[0].status,'skipped');assert.deepEqual(r.output,{fallback:true});
 const oversized={nodes:Array.from({length:25},()=>node({fields:{}},{path:'missing',operator:'exists'}))};assert.equal(executeWorkflow(oversized,{x:'a'.repeat(60000)}).status,'failed');
});
test('invalid conditional configuration fails validation before reaching durable storage',async()=>{
 const e=envFor(),state=await call(e,'/api/state');const bad={id:'bad',name:'Bad',nodes:[node({fields:{}},{path:'constructor.x',operator:'exists'})]};const r=await call(e,'/api/state','alice','PUT',{expectedRevision:state.data.revision,state:{...state.data.state,workflows:[bad]}});assert.equal(r.status,400);assert.equal(r.data.error.code,'INVALID_CONDITION');e.DB.close();
});
test('workspace exports include owned editable records and metadata without vault or endpoint secrets',async()=>{
 const e=envFor(),w=await seed(e),c=await credential(e),h=await call(e,'/api/webhooks','alice','POST',{workflowId:w.id,label:'Signed trigger'});await seed(e,'bob');const r=await call(e,'/api/account/export');assert.equal(r.data.format,'flow-workspace-v2');assert.equal(r.data.workspace.workflows.length,1);assert.equal(r.data.metadata.credentials[0].id,c);const serialized=JSON.stringify(r.data);assert.ok(!serialized.includes('never-export-this-secret'));assert.ok(!serialized.includes(h.data.secret));assert.ok(!serialized.includes('ciphertext'));assert.equal((await call(e,'/api/account/export','bob')).data.metadata.credentials.length,0);e.DB.close();
});
test('restore replaces records atomically, pauses triggers and clears credential references',async()=>{
 const e=envFor(),w=await seed(e),c=await credential(e);const h=await call(e,'/api/webhooks','alice','POST',{workflowId:w.id,label:'Trigger'});await call(e,'/api/webhooks/'+h.data.id,'alice','PATCH',{enabled:true,revision:0});await call(e,'/api/schedules','alice','POST',{workflowId:w.id,intervalMinutes:60,enabled:true,input:{}});
 const backup=(await call(e,'/api/account/export')).data;backup.workspace.workflows[0].name='Restored';backup.workspace.workflows[0].nodes[0].credentialId=c;
 const current=(await call(e,'/api/state')).data,r=await call(e,'/api/account/import','alice','POST',{backup,expectedRevision:current.revision});assert.equal(r.status,200);assert.equal((await call(e,'/api/state')).data.state.workflows[0].name,'Restored');assert.equal((await call(e,'/api/state')).data.state.workflows[0].nodes[0].credentialId,undefined);
 assert.equal((await call(e,'/api/schedules')).data.schedules[0].enabled,0);assert.equal((await call(e,'/api/webhooks')).data.webhooks[0].enabled,0);assert.equal((await call(e,'/api/credentials')).data.credentials.length,1);e.DB.close();
});
test('stale, invalid and pending-work restores do not change workspace records or triggers',async()=>{
 const e=envFor(),w=await seed(e),backup=(await call(e,'/api/account/export')).data,current=(await call(e,'/api/state')).data;
 assert.equal((await call(e,'/api/account/import','alice','POST',{backup,expectedRevision:0})).status,409);
 assert.equal((await call(e,'/api/account/import','alice','POST',{backup:{format:'unknown'},expectedRevision:current.revision})).status,400);
 const id=await queue(e,w);assert.equal((await call(e,'/api/account/import','alice','POST',{backup,expectedRevision:current.revision})).status,409);assert.equal((await call(e,'/api/state')).data.revision,current.revision);
 await call(e,'/api/runs/'+id+'/cancel','alice','POST',{});assert.equal((await call(e,'/api/account/import','alice','POST',{backup,expectedRevision:current.revision})).status,200);e.DB.close();
});
test('history export paginates owned payloads and steps without losing same-time rows',async()=>{
 const e=envFor(),w=await seed(e);for(let i=0;i<12;i++){await queue(e,w,{i});await drainQueue(e,executeNode);}await seed(e,'bob');const first=await call(e,'/api/account/history-export');assert.equal(first.data.executions.length,10);assert.ok(first.data.nextCursor.length>50);const second=await call(e,'/api/account/history-export?before='+encodeURIComponent(first.data.nextCursor));assert.equal(second.data.executions.length,2);assert.equal(new Set([...first.data.executions,...second.data.executions].map(r=>r.id)).size,12);assert.equal((await call(e,'/api/account/history-export','bob')).data.executions.length,0);assert.equal(first.data.executions[0].steps.length,1);e.DB.close();
});
test('retention is revision checked and cleanup preserves active, review and other-account runs',async()=>{
 const e=envFor(),w=await seed(e),bob=await seed(e,'bob');const a=await queue(e,w),b=await queue(e,w),c=await queue(e,bob,{},'bob');await drainQueue(e,executeNode);const waiting=await queue(e,w);await e.DB.prepare("UPDATE executions SET finished_at='2000-01-01T00:00:00Z' WHERE id IN (?,?,?)").bind(a,b,c).run();await e.DB.prepare("UPDATE executions SET status='needs_review' WHERE id=?").bind(b).run();await e.DB.prepare("UPDATE queue_jobs SET status='needs_review' WHERE id=?").bind(b).run();
 const settings=await call(e,'/api/account');assert.equal((await call(e,'/api/account','alice','PATCH',{retentionDays:7,revision:settings.data.revision})).status,200);assert.equal((await call(e,'/api/account','alice','PATCH',{retentionDays:10,revision:settings.data.revision})).status,409);assert.equal((await call(e,'/api/account','alice','PATCH',{retentionDays:1,revision:1})).status,400);
 assert.equal((await cleanupHistory(e,'alice')).removed,1);assert.equal((await call(e,'/api/runs/'+a)).status,404);assert.equal((await call(e,'/api/runs/'+b)).data.status,'needs_review');assert.equal((await call(e,'/api/runs/'+waiting)).data.status,'queued');assert.equal((await call(e,'/api/runs/'+c,'bob')).status,200);e.DB.close();
});
test('delete requires exact confirmation, refuses running jobs, purges owned data and prevents silent recreation',async()=>{
 const e=envFor(),w=await seed(e);await seed(e,'bob');await credential(e);await ticket(e);await call(e,'/api/webhooks','alice','POST',{workflowId:w.id,label:'Test'});const id=await queue(e,w);
 assert.equal((await call(e,'/api/account','alice','DELETE',{confirmation:'wrong'})).status,400);await e.DB.prepare("UPDATE queue_jobs SET status='running',lease_until=? WHERE id=?").bind(Date.now()+180000,id).run();assert.equal((await call(e,'/api/account','alice','DELETE',{confirmation:'DELETE MY DATA'})).status,409);
 await e.DB.prepare("UPDATE queue_jobs SET status='queued',lease_until=0 WHERE id=?").bind(id).run();assert.equal((await call(e,'/api/account','alice','DELETE',{confirmation:'DELETE MY DATA'})).status,200);
 for(const table of ['users','workspaces','workflows','credentials','webhook_endpoints','support_requests','support_messages','queue_jobs','executions']){const col=table==='users'?'id':'owner_id';assert.equal((await e.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${col}=?`).bind('alice').first()).n,0,table);}
 assert.equal((await call(e,'/api/state')).status,410);assert.equal((await call(e,'/api/account')).data.state,'deleted');assert.equal((await call(e,'/api/state','bob')).status,200);assert.equal((await call(e,'/api/account/reopen','alice','POST',{confirmation:'START NEW'})).status,200);assert.equal((await call(e,'/api/state')).data.state.workflows.length,0);e.DB.close();
});
test('a request already in flight cannot recreate a workspace after concurrent deletion',async()=>{
 const e=envFor();await seed(e);const batch=e.DB.batch.bind(e.DB);let once=true;e.DB.batch=async queries=>{if(once&&queries[0].sql.startsWith('INSERT INTO users')){once=false;assert.equal((await call(e,'/api/account','alice','DELETE',{confirmation:'DELETE MY DATA'})).status,200);}return batch(queries);};assert.equal((await call(e,'/api/state')).status,410);assert.equal((await e.DB.prepare("SELECT count(*) AS n FROM users WHERE id='alice'").first()).n,0);e.DB.close();
});
test('concurrent enqueue cannot resurrect deleted workspace records',async()=>{
 const e=envFor(),w=await seed(e),batch=e.DB.batch.bind(e.DB);let once=true;e.DB.batch=async queries=>{if(once&&queries[0].sql.startsWith('INSERT OR IGNORE INTO executions')){once=false;assert.equal((await call(e,'/api/account','alice','DELETE',{confirmation:'DELETE MY DATA'})).status,200);}return batch(queries);};const result=await call(e,'/api/workflows/'+w.id+'/enqueue','alice','POST',{input:{}},{'Idempotency-Key':'race'});assert.equal(result.status,410);assert.equal((await e.DB.prepare('SELECT count(*) AS n FROM queue_jobs').first()).n,0);e.DB.close();
});
test('support creation, replies, closure and reopening persist and enforce revision checks',async()=>{
 const e=envFor(),created=await ticket(e),id=created.data.id;assert.equal(created.status,201);let d=(await call(e,'/api/support/'+id)).data;assert.equal(d.messages.length,1);
 assert.equal((await call(e,'/api/support/'+id+'/messages','operator','POST',{message:'Operator response',revision:d.revision})).status,200);d=(await call(e,'/api/support/'+id)).data;assert.equal(d.status,'answered');assert.equal(d.messages.at(-1).author,'support');
 assert.equal((await call(e,'/api/support/'+id+'/messages','alice','POST',{message:'Thank you',revision:0})).status,409);
 assert.equal((await call(e,'/api/support/'+id,'alice','PATCH',{status:'closed',revision:d.revision})).status,200);d=(await call(e,'/api/support/'+id)).data;assert.equal(d.status,'closed');assert.equal((await call(e,'/api/support/'+id,'alice','PATCH',{status:'open',revision:d.revision})).status,200);e.DB.close();
});
test('support permissions use configured trusted identity, reject forged roles and isolate conversations',async()=>{
 const e=envFor(),id=(await ticket(e)).data.id;assert.equal((await call(e,'/api/support/'+id,'bob')).status,404);assert.equal((await call(e,'/api/support?inbox=1','bob')).status,403);assert.equal((await call(e,'/api/support?inbox=1','bob','GET',undefined,{'x-support-admin':'true'})).status,403);assert.equal((await call(e,'/api/support?inbox=1','operator')).data.requests.length,1);assert.equal((await call(e,'/api/support','bob')).data.requests.length,0);e.DB.close();
});
test('support idempotency tolerates redelivery but rejects mismatched concurrent reuse',async()=>{
 const e=envFor(),key='support-dedupe',a=await ticket(e,'alice',key),b=await ticket(e,'alice',key);assert.equal(a.data.id,b.data.id);assert.equal((await ticket(e,'alice',key,{subject:'Changed',message:'Different'})).status,409);
 const results=await Promise.all([ticket(e,'alice','concurrent',{subject:'One',message:'First'}),ticket(e,'alice','concurrent',{subject:'Two',message:'Second'})]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);e.DB.close();
});
test('operations aggregates only the caller account and reports stale heartbeat without secrets',async()=>{
 const e=envFor(),a=await seed(e),b=await seed(e,'bob');await queue(e,a);await queue(e,b,{},'bob');const op=await call(e,'/api/operations');assert.deepEqual(op.data.queue,[{status:'queued',count:1}]);assert.equal(op.data.dispatcherStale,true);assert.equal(op.data.billing,'parked');assert.ok(!JSON.stringify(op.data).includes(e.VAULT_KEY_V1));await call(e,'/api/internal/scheduler/tick',null,'POST',{});assert.equal((await call(e,'/api/operations')).data.dispatcherStale,false);e.DB.close();
});
test('launch management routes reject anonymous, cross-origin and reserved-key requests',async()=>{
 const e=envFor();for(const path of ['/api/account/export','/api/operations','/api/support'])assert.equal((await call(e,path,null)).status,401);assert.equal((await call(e,'/api/account','alice','DELETE',{confirmation:'DELETE MY DATA'},{Origin:'https://evil.test'})).status,403);const response=await handleAPI(new Request(origin+'/api/support',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-Flow-Request':'1','oai-authenticated-user-id':'alice'},body:'{"__proto__":{},"subject":"x","message":"x"}'}),e);assert.equal(response.status,400);e.DB.close();
});
