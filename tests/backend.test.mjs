import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleAPI, executeWorkflow } from '../worker/runtime.mjs';
import { openDatabase } from '../scripts/sqlite-adapter.mjs';
const origin='https://platform.test';
function request(path,user='alice',method='GET',body,headers={}){return new Request(origin+path,{method,headers:{...(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.test'}:{}),...(body!==undefined?{'Content-Type':'application/json',Origin:origin,'X-Flow-Request':'1'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
const node=(app,parameters={},operation)=>({id:crypto.randomUUID(),app,name:app,operation:operation||({'manual':'Receive input','set-fields':'Set fields','filter-items':'Filter items'})[app],parameters});
function state(workflows=[]){return {profile:{name:'Test workspace',person:'Test Builder'},workflows,validations:[],connections:[]};}
function workflow(nodes){return {id:crypto.randomUUID(),name:'Test workflow',nodes,updated:new Date().toISOString()};}
async function seed(db,user,w){await handleAPI(request('/api/state',user),{DB:db});const r=await handleAPI(request('/api/state',user,'PUT',{expectedRevision:0,state:state([w])}),{DB:db});assert.equal(r.status,200);}
test('anonymous API reads/writes fail closed; identity status is explicit',async()=>{
 const db=openDatabase();assert.equal((await handleAPI(request('/api/state',null),{DB:db})).status,401);
 assert.equal((await handleAPI(request('/api/state',null,'PUT',{expectedRevision:0,state:state()}),{DB:db})).status,401);
 assert.equal((await (await handleAPI(request('/api/me',null),{DB:db})).json()).user,null);db.close();
});
test('cross-origin and missing application headers cannot write',async()=>{
 const db=openDatabase();for(const headers of [{Origin:'https://evil.test'},{'X-Flow-Request':''},{'Sec-Fetch-Site':'cross-site'}])assert.equal((await handleAPI(request('/api/state','alice','PUT',{expectedRevision:0,state:state()},headers),{DB:db})).status,403);db.close();
});
test('workspaces and workflow records are isolated by authenticated user',async()=>{
 const db=openDatabase(),w=workflow([node('manual')]);await seed(db,'alice',w);
 const bob=await (await handleAPI(request('/api/state','bob'),{DB:db})).json();assert.equal(bob.state.workflows.length,0);
 const run=await handleAPI(request('/api/workflows/'+w.id+'/run','bob','POST',{input:{}},{'Idempotency-Key':crypto.randomUUID()}),{DB:db});assert.equal(run.status,404);
 const alice=await (await handleAPI(request('/api/state','alice'),{DB:db})).json();assert.equal(alice.state.workflows[0].id,w.id);db.close();
});
test('stale revisions cannot overwrite workspace rows or profile',async()=>{
 const db=openDatabase(),w=workflow([node('manual')]);await seed(db,'alice',w);
 const stale=await handleAPI(request('/api/state','alice','PUT',{expectedRevision:0,state:{...state(),profile:{name:'Stale',person:'Old'}}}),{DB:db});assert.equal(stale.status,409);
 const loaded=await (await handleAPI(request('/api/state','alice'),{DB:db})).json();assert.equal(loaded.revision,1);assert.equal(loaded.state.workflows.length,1);assert.equal(loaded.state.profile.name,'Test workspace');db.close();
});
test('database records survive closing and reopening the local SQL adapter',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'automon-')),file=join(dir,'test.sqlite3'),w=workflow([node('manual')]);let db=openDatabase(file);await seed(db,'alice',w);db.close();db=openDatabase(file);const loaded=await (await handleAPI(request('/api/state','alice'),{DB:db})).json();assert.equal(loaded.state.workflows[0].id,w.id);db.close();await rm(dir,{recursive:true,force:true});
});
test('real manual, filter and mapping steps produce the expected output',()=>{
 const w=workflow([node('manual'),node('filter-items',{path:'items',field:'active',equals:true}),node('set-fields',{fields:{approved:{$path:'items'},stage:'ready'}})]);
 const result=executeWorkflow(w,{items:[{name:'A',active:true},{name:'B',active:false}]});assert.equal(result.status,'succeeded');assert.deepEqual(result.output,{approved:[{name:'A',active:true}],stage:'ready'});assert.equal(result.steps.length,3);
});
test('executions and steps are persisted; idempotent retries do not rerun',async()=>{
 const db=openDatabase(),w=workflow([node('manual'),node('set-fields',{fields:{result:{$path:'name'}}})]);await seed(db,'alice',w);const key=crypto.randomUUID(),path='/api/workflows/'+w.id+'/run';
 const call=()=>handleAPI(request(path,'alice','POST',{input:{name:'Ada'}},{'Idempotency-Key':key}),{DB:db});
 const first=await (await call()).json(),second=await (await call()).json();assert.equal(first.status,'succeeded');assert.equal(first.id,second.id);assert.deepEqual(first.output,{result:'Ada'});assert.equal(first.steps.length,2);
 const list=await (await handleAPI(request('/api/runs','alice'),{DB:db})).json();assert.equal(list.runs.length,1);
 assert.equal((await handleAPI(request('/api/runs/'+first.id,'bob'),{DB:db})).status,404);
 const different=await handleAPI(request(path,'alice','POST',{input:{name:'Different'}},{'Idempotency-Key':key}),{DB:db});assert.equal(different.status,409);db.close();
});
test('external connectors require an authorized credential and preserve failure history',async()=>{
 const db=openDatabase(),w=workflow([node('slack',{},'Send a message')]);await seed(db,'alice',w);
 const r=await (await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:{}},{'Idempotency-Key':crypto.randomUUID()}),{DB:db})).json();assert.equal(r.status,'failed');assert.match(r.error,/credential/);assert.equal(r.steps[0].status,'failed');db.close();
});
test('invalid node configuration fails a run without succeeding later steps',()=>{
 const r=executeWorkflow(workflow([node('set-fields',{fields:{x:{$path:'missing'}}}),node('manual')]),{});assert.equal(r.status,'failed');assert.equal(r.steps.length,1);assert.match(r.error,/not found/);
});
test('request, record and configuration limits are enforced',async()=>{
 const db=openDatabase();await handleAPI(request('/api/state'),{DB:db});
 const invalid=workflow([node('manual',{apiKey:'not-a-real-key'})]);assert.equal((await handleAPI(request('/api/state','alice','PUT',{expectedRevision:0,state:state([invalid])}),{DB:db})).status,400);
 assert.equal((await handleAPI(request('/api/state','alice','PUT',null),{DB:db})).status,400);
 assert.equal((await handleAPI(request('/api/state','alice','PUT',{padding:'x'.repeat(530000)}),{DB:db})).status,413);db.close();
});
test('reserved object keys and malformed JSON do not reach storage',async()=>{
 const db=openDatabase();for(const raw of ['{"__proto__":{}}','{bad']){const r=await handleAPI(new Request(origin+'/api/state',{method:'PUT',headers:{'oai-authenticated-user-id':'alice',Origin:origin,'X-Flow-Request':'1','Content-Type':'application/json'},body:raw}),{DB:db});assert.equal(r.status,400);}db.close();
});
test('archived workflows cannot be executed',async()=>{
 const db=openDatabase(),w={...workflow([node('manual')]),archived:true};await seed(db,'alice',w);assert.equal((await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:{}},{'Idempotency-Key':crypto.randomUUID()}),{DB:db})).status,409);db.close();
});
test('oversized engine input and aggregate execution data are bounded',()=>{
 assert.throws(()=>executeWorkflow(workflow([node('manual')]),{text:'x'.repeat(70000)}),/64 KB/);
 const r=executeWorkflow(workflow(Array.from({length:6},()=>node('manual'))),{text:'x'.repeat(50000)});assert.equal(r.status,'failed');assert.match(r.error,/aggregate budget/);
});
test('null execution input is preserved and request keys are required',async()=>{
 const db=openDatabase(),w=workflow([node('manual')]);await seed(db,'alice',w);
 assert.equal((await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:null}),{DB:db})).status,400);
 const run=await (await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:null},{'Idempotency-Key':crypto.randomUUID()}),{DB:db})).json();assert.equal(run.status,'succeeded');assert.equal(run.input,null);assert.equal(run.output,null);db.close();
});
test('run rate limits are enforced while idempotent retries reuse a result',async()=>{
 const db=openDatabase(),w=workflow([node('manual')]);await seed(db,'alice',w);let firstKey;
 for(let i=0;i<10;i++){const key=crypto.randomUUID();firstKey ||= key;const r=await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:{}},{'Idempotency-Key':key}),{DB:db});assert.equal(r.status,200);}
 assert.equal((await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:{}},{'Idempotency-Key':crypto.randomUUID()}),{DB:db})).status,429);
 assert.equal((await handleAPI(request('/api/workflows/'+w.id+'/run','alice','POST',{input:{}},{'Idempotency-Key':firstKey}),{DB:db})).status,200);db.close();
});
