import { launchAPI, assertActiveAccount, cleanupHistory, supportAdmin } from './launch.mjs';
import { validateCondition, conditionMatches } from './conditions.mjs';
import { deliveryAPI, receiveWebhook, enqueueWorkflow, drainQueue } from './delivery.mjs';
import { serviceAPI, executeExternal, runtimeConnectorOps } from './services.mjs';
// Hosted identity is injected by Sites dispatch. Never expose this Worker directly
// through a second ingress that accepts caller-supplied identity headers.
export class APIError extends Error {
  constructor(status, code, message) { super(message); this.status=status; this.code=code; }
}
const fail=(status,code,message)=>{throw new APIError(status,code,message);};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const bytes=v=>new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)).length;
const now=()=>new Date().toISOString();
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie'}});
const text=(v,max=120)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const identifier=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const parse=s=>JSON.parse(s);
export const runtimeOperations={'webhook':['Receive a request'],'manual':['Receive input'],'set-fields':['Set fields'],'filter-items':['Filter items']};
function inspectJSON(v,depth=0){
  if(depth>20)fail(400,'JSON_TOO_DEEP','JSON may be at most 20 levels deep.');
  if(v&&typeof v==='object')for(const [key,value] of Object.entries(v)){
    if(['__proto__','prototype','constructor'].includes(key))fail(400,'UNSAFE_KEY','Reserved object keys are not allowed.');
    inspectJSON(value,depth+1);
  }
}
function noSecrets(v){
  if(v&&typeof v==='object')for(const [key,value] of Object.entries(v)){
    if(/^(?:password|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|client[_-]?secret)$/i.test(key))fail(400,'SECRET_IN_CONFIG','Store credentials in the encrypted vault, not workflow configuration.');
    noSecrets(value);
  }
}
export async function readJSON(request,limit=524288,rawResult=null){
  if(!(request.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))fail(415,'JSON_REQUIRED','Send application/json.');
  const reader=request.body?.getReader();if(!reader)fail(400,'JSON_REQUIRED','A JSON body is required.');
  let size=0,chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();fail(413,'BODY_TOO_LARGE','Request body exceeds the allowed size.');}chunks.push(value);}}
  finally{reader.releaseLock();}
  const combined=new Uint8Array(size);let pos=0;for(const chunk of chunks){combined.set(chunk,pos);pos+=chunk.length;}
  let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(combined));}catch{fail(400,'INVALID_JSON','Request must contain valid UTF-8 JSON.');}
  if(!object(value))fail(400,'OBJECT_REQUIRED','The request body must be a JSON object.');
  inspectJSON(value);if(rawResult)rawResult.bytes=combined;return value;
}
export function identity(request){
  const id=request.headers.get('oai-authenticated-user-id');
  if(!id)return null;
  if(!text(id,200))fail(401,'INVALID_IDENTITY','Invalid platform identity.');
  const email=request.headers.get('oai-authenticated-user-email')||'';
  let name=request.headers.get('oai-authenticated-user-full-name')||email.split('@')[0]||'Builder';
  if(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name);}catch{name='Builder';}}
  return {id,email,name:name.slice(0,80)};
}
function csrf(request){
  if(!['GET','HEAD','OPTIONS'].includes(request.method)){
    if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('x-flow-request')!=='1'||request.headers.get('sec-fetch-site')==='cross-site')fail(403,'ORIGIN_REJECTED','A same-origin application request is required.');
  }
}
async function ensureAccount(db,user){
  await db.batch([
    db.prepare("INSERT INTO users(id,email,created_at) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state<>'active') ON CONFLICT(id) DO UPDATE SET email=excluded.email WHERE NOT EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state<>'active')").bind(user.id,user.email,now(),user.id,user.id),
    db.prepare('INSERT OR IGNORE INTO account_controls(owner_id,updated_at) VALUES(?,?)').bind(user.id,now()),
    db.prepare("INSERT OR IGNORE INTO workspaces(owner_id,profile_json) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state<>'active') AND EXISTS(SELECT 1 FROM users WHERE id=?)").bind(user.id,JSON.stringify({name:'Your workspace',person:user.name}),user.id,user.id)
  ]);
}
async function limitRate(db,user,kind,limit){
  const bucket=kind+':'+Math.floor(Date.now()/60000);
  const row=await db.prepare('INSERT INTO rate_limits(owner_id,bucket,used) VALUES(?,?,1) ON CONFLICT(owner_id,bucket) DO UPDATE SET used=used+1 RETURNING used').bind(user,bucket).first();
  if(row.used>limit)fail(429,'RATE_LIMIT','Too many requests. Try again in a minute.');
  // Expired rate counters contain no product records.
  await db.prepare("DELETE FROM rate_limits WHERE owner_id=? AND (bucket LIKE 'run:%' OR bucket LIKE 'write:%') AND bucket NOT LIKE ? AND bucket NOT LIKE ?").bind(user,'run:'+Math.floor(Date.now()/60000),'write:'+Math.floor(Date.now()/60000)).run();
}
function checkWorkflow(w){
  if(!object(w)||!identifier(w.id)||!text(w.name)||!Array.isArray(w.nodes)||w.nodes.length>25)fail(400,'INVALID_WORKFLOW','A workflow needs a valid ID, name and at most 25 steps.');
  const seen=new Set();
  for(const n of w.nodes){
    if(!object(n)||!identifier(n.id)||seen.has(n.id)||!identifier(n.app)||!text(n.name,100)||!text(n.operation,100)||!object(n.parameters)||bytes(n.parameters)>16384)fail(400,'INVALID_NODE','A step has invalid or duplicate identifiers, operation or configuration.');
    seen.add(n.id);noSecrets(n.parameters);try{validateCondition(n.when);}catch(e){fail(400,'INVALID_CONDITION',e.message);}
  }
  for(const n of w.nodes)if(n.credentialId&&!identifier(n.credentialId))fail(400,'INVALID_CREDENTIAL_REFERENCE','Invalid credential reference.');
  return {id:w.id,name:w.name.trim(),nodes:w.nodes.map(n=>({id:n.id,app:n.app,name:n.name,operation:n.operation,parameters:n.parameters,...(n.credentialId?{credentialId:n.credentialId}:{}),...(n.when?{when:n.when}:{})})),sourceTemplate:typeof w.sourceTemplate==='string'?w.sourceTemplate.slice(0,100):null,updated:now(),archived:Boolean(w.archived)};
}
function cleanState(value){
  if(!object(value)||!object(value.profile)||!text(value.profile.name,80)||!text(value.profile.person,80))fail(400,'INVALID_PROFILE','Workspace and display names are required.');
  for(const [key,limit] of [['workflows',100],['validations',200],['connections',100]])if(!Array.isArray(value[key])||value[key].length>limit)fail(400,'STATE_LIMIT','Workspace exceeds the allowed record count.');
  const workflows=value.workflows.map(checkWorkflow);
  if(new Set(workflows.map(w=>w.id)).size!==workflows.length)fail(400,'DUPLICATE_ID','Workflow IDs must be unique.');
  const validations=value.validations.map(v=>{
    if(!object(v)||!identifier(v.id)||!identifier(v.workflowId)||!text(v.name)||!Number.isInteger(v.nodes)||v.nodes<0||v.nodes>25||!Array.isArray(v.errors)||v.errors.length>30||v.errors.some(e=>!text(e,500))||!text(v.at,40))fail(400,'INVALID_VALIDATION','Invalid structural validation record.');
    return {id:v.id,workflowId:v.workflowId,name:v.name,nodes:v.nodes,errors:v.errors,at:v.at};
  });
  const connections=value.connections.map(c=>{if(!object(c)||!identifier(c.id)||!identifier(c.app)||!text(c.name,100))fail(400,'INVALID_CONNECTION','Invalid planning record.');return {id:c.id,app:c.app,name:c.name};});
  for(const rows of [validations,connections])if(new Set(rows.map(r=>r.id)).size!==rows.length)fail(400,'DUPLICATE_ID','Record IDs must be unique.');
  return {profile:{name:value.profile.name.trim(),person:value.profile.person.trim()},workflows,validations,connections};
}
async function loadState(db,user){
  const row=await db.prepare('SELECT profile_json,revision FROM workspaces WHERE owner_id=?').bind(user.id).first();
  const results=await db.batch(['workflows','validations','connections'].map(table=>db.prepare(`SELECT data_json FROM ${table} WHERE owner_id=? ORDER BY rowid`).bind(user.id)));
  return {revision:row.revision,state:{profile:{...parse(row.profile_json),email:user.email},workflows:results[0].results.map(r=>parse(r.data_json)),validations:results[1].results.map(r=>parse(r.data_json)),connections:results[2].results.map(r=>parse(r.data_json))}};
}
async function writeState(db,user,body){
  if(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)fail(400,'REVISION_REQUIRED','A workspace revision is required.');
  const state=cleanState(body.state),token=crypto.randomUUID();
  const guard='EXISTS(SELECT 1 FROM workspaces WHERE owner_id=? AND write_token=?)';
  const restoreGuard=body.restoreControl?" AND NOT EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND status NOT IN ('succeeded','failed','cancelled','needs_review')) AND NOT EXISTS(SELECT 1 FROM executions WHERE owner_id=? AND status='running')":'';
  const queries=[db.prepare("UPDATE workspaces SET profile_json=?,revision=revision+1,write_token=? WHERE owner_id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state<>'active')"+restoreGuard).bind(JSON.stringify(state.profile),token,user.id,body.expectedRevision,user.id,...(body.restoreControl?[user.id,user.id]:[]))];
  if(body.restoreControl)for(const table of ['schedules','webhook_endpoints'])queries.push(db.prepare(`UPDATE ${table} SET enabled=0,revision=revision+1 WHERE owner_id=? AND ${guard}`).bind(user.id,user.id,token));
  for(const table of ['workflows','validations','connections']){
    queries.push(db.prepare(`DELETE FROM ${table} WHERE owner_id=? AND ${guard}`).bind(user.id,user.id,token));
    for(const record of state[table]){
      if(table==='workflows')queries.push(db.prepare(`INSERT INTO workflows(owner_id,id,name,data_json,updated_at) SELECT ?,?,?,?,? WHERE ${guard}`).bind(user.id,record.id,record.name,JSON.stringify(record),record.updated,user.id,token));
      else queries.push(db.prepare(`INSERT INTO ${table}(owner_id,id,data_json) SELECT ?,?,? WHERE ${guard}`).bind(user.id,record.id,JSON.stringify(record),user.id,token));
    }
  }
  const results=await db.batch(queries);
  if(results[0].meta.changes!==1)fail(409,'REVISION_CONFLICT','Your workspace changed in another session. Export unsaved work, then reload before saving again.');
  return {revision:body.expectedRevision+1};
}
function getPath(input,path){
  if(typeof path!=='string'||path.length>200)throw Error('A field path must be a string of at most 200 characters.');
  if(path==='')return input;let value=input;const parts=path.split('.');if(parts.length>12)throw Error('Field path is too deep.');
  for(const key of parts){if(['__proto__','constructor','prototype'].includes(key))throw Error('Reserved field path.');if(value===null||typeof value!=='object'||!own(value,key))throw Error('Input field not found: '+path);value=value[key];}
  return value;
}
function bounded(value,limit=65536){if(bytes(value)>limit)throw Error('Step output exceeds 64 KB.');return value;}
export function executeNode(node,input){
  if(!runtimeOperations[node.app]?.includes(node.operation))throw Error('Connector is not executable yet: '+node.app);
  const p=node.parameters;
  if(node.app==='manual'||node.app==='webhook')return bounded(structuredClone(input));
  if(node.app==='set-fields'){
    if(!object(p.fields)||Object.keys(p.fields).length>100)throw Error('Set fields requires a fields object with at most 100 fields.');
    const output=p.keepInput&&object(input)?structuredClone(input):{};
    for(const [key,value] of Object.entries(p.fields)){
      if(['__proto__','constructor','prototype'].includes(key)||!key||key.length>100)throw Error('Invalid output field name.');
      output[key]=object(value)&&Object.keys(value).length===1&&own(value,'$path')?structuredClone(getPath(input,value.$path)):structuredClone(value);
    }
    return bounded(output);
  }
  if(node.app==='filter-items'){
    const items=getPath(input,p.path??'items');if(!Array.isArray(items)||items.length>1000)throw Error('Filter items requires an array of at most 1,000 items.');
    if(typeof p.field!=='string'||!own(p,'equals'))throw Error('Filter items requires field and equals parameters.');
    return bounded({items:items.filter(item=>{try{return JSON.stringify(getPath(item,p.field))===JSON.stringify(p.equals);}catch{return false;}})});
  }
}
export function executeWorkflow(workflow,input){
  inspectJSON(input);if(bytes(input)>65536)throw Error('Execution input exceeds 64 KB.');
  if(!workflow.nodes.length)throw Error('Add at least one step before running.');
  let output=structuredClone(input),total=bytes(input),steps=[];
  for(const node of workflow.nodes){
    const before=output,t=Date.now();
    try{
      if(!conditionMatches(node.when,before)){const skippedWeight=bytes(before)*2;if(total+skippedWeight>262144)throw Error('Execution data exceeds the 256 KB aggregate budget.');total+=skippedWeight;steps.push({node_id:node.id,name:node.name,status:'skipped',input:before,output:before,duration_ms:0});continue;}
      output=executeNode(node,before);const weight=bytes(before)+bytes(output);
      if(total+weight>262144)throw Error('Execution data exceeds the 256 KB aggregate budget.');
      total+=weight;
      steps.push({node_id:node.id,name:node.name,status:'succeeded',input:before,output,duration_ms:Date.now()-t});
    }catch(error){steps.push({node_id:node.id,name:node.name,status:'failed',input:total+bytes(before)<=262144?before:null,output:null,error:error.message,duration_ms:Date.now()-t});return {status:'failed',output:null,error:error.message,steps};}
  }
  return {status:'succeeded',output,error:null,steps};
}
const runSummary=r=>({id:r.id,workflowId:r.workflow_id,name:r.workflow_name,status:r.status,startedAt:r.started_at,finishedAt:r.finished_at,error:r.error});
export async function executeConnectedWorkflow(env,owner,workflow,input){
  inspectJSON(input);if(bytes(input)>65536)throw Error('Execution input exceeds 64 KB.');if(!workflow.nodes.length)throw Error('Add at least one step before running.');
  let output=structuredClone(input),total=bytes(input),steps=[],started=Date.now();
  for(const node of workflow.nodes){const before=output,t=Date.now();try{if(Date.now()-started>20000)throw Error('Execution time budget exceeded.');if(!conditionMatches(node.when,before)){const skippedWeight=bytes(before)*2;if(total+skippedWeight>262144)throw Error('Execution data exceeds the 256 KB aggregate budget.');total+=skippedWeight;steps.push({node_id:node.id,name:node.name,status:'skipped',input:before,output:before,duration_ms:0});continue;}output=runtimeOperations[node.app]?executeNode(node,before):await executeExternal(env,owner,node,before);bounded(output);const weight=bytes(before)+bytes(output);if(total+weight>262144)throw Error('Execution data exceeds the 256 KB aggregate budget.');total+=weight;steps.push({node_id:node.id,name:node.name,status:'succeeded',input:before,output,duration_ms:Date.now()-t});}catch(error){steps.push({node_id:node.id,name:node.name,status:'failed',input:total+bytes(before)<=262144?before:null,output:null,error:error.message,duration_ms:Date.now()-t});return {status:'failed',output:null,error:error.message,steps};}}
  return {status:'succeeded',output,error:null,steps};
}
async function runDetail(db,user,id){
  const r=await db.prepare('SELECT * FROM executions WHERE owner_id=? AND id=?').bind(user,id).first();if(!r)fail(404,'NOT_FOUND','Execution not found.');
  if(r.status==='running'&&!await db.prepare('SELECT id FROM queue_jobs WHERE owner_id=? AND id=?').bind(user,id).first()&&Date.now()-Date.parse(r.started_at)>120000){r.finished_at=now();await db.prepare("UPDATE executions SET status='failed',finished_at=?,error='Execution was interrupted before completion.' WHERE owner_id=? AND id=? AND status='running'").bind(r.finished_at,user,id).run();r.status='failed';r.error='Execution was interrupted before completion.';}
  const steps=await db.prepare('SELECT * FROM execution_steps WHERE owner_id=? AND execution_id=? ORDER BY step_index').bind(user,id).all();
  return {...runSummary(r),input:parse(r.input_json),queued:Boolean(await db.prepare('SELECT id FROM queue_jobs WHERE owner_id=? AND id=?').bind(user,id).first()),output:r.output_json?parse(r.output_json):null,steps:steps.results.map(s=>({...s,input:parse(s.input_json),output:s.output_json?parse(s.output_json):null,input_json:undefined,output_json:undefined,owner_id:undefined,execution_id:undefined}))};
}
async function startRun(db,user,workflowId,body,key,env={DB:db}){
  if(!identifier(key))fail(400,'IDEMPOTENCY_REQUIRED','Send a valid Idempotency-Key header.');
  const existing=await db.prepare('SELECT id FROM executions WHERE owner_id=? AND request_key=?').bind(user.id,key).first();
  if(existing){const detail=await runDetail(db,user.id,existing.id);if(detail.workflowId!==workflowId||JSON.stringify(detail.input)!==JSON.stringify(own(body,'input')?body.input:{}))fail(409,'IDEMPOTENCY_REUSE','This request key was used for a different workflow or input.');return detail;}
  const row=await db.prepare('SELECT data_json FROM workflows WHERE owner_id=? AND id=?').bind(user.id,workflowId).first();if(!row)fail(404,'NOT_FOUND','Workflow not found.');
  const workflow=parse(row.data_json);if(workflow.archived)fail(409,'ARCHIVED','Restore the workflow before running it.');
  const input=own(body,'input')?body.input:{};if(bytes(input)>65536)fail(413,'INPUT_TOO_LARGE','Execution input exceeds 64 KB.');
  await limitRate(db,user.id,'run',10);
  const id=crypto.randomUUID();
  const inserted=await db.prepare("INSERT OR IGNORE INTO executions(owner_id,id,workflow_id,workflow_name,request_key,status,started_at,input_json) VALUES(?,?,?,?,?,'running',?,?)").bind(user.id,id,workflowId,workflow.name,key,now(),JSON.stringify(input)).run();
  if(!inserted.meta.changes){const duplicate=await db.prepare('SELECT id FROM executions WHERE owner_id=? AND request_key=?').bind(user.id,key).first();return runDetail(db,user.id,duplicate.id);}
  let result;try{result=await executeConnectedWorkflow(env,user.id,workflow,input);}catch(e){result={status:'failed',output:null,error:e.message,steps:[]};}
  const statements=result.steps.map((s,i)=>db.prepare('INSERT INTO execution_steps(owner_id,execution_id,step_index,node_id,name,status,input_json,output_json,error,duration_ms) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(user.id,id,i,s.node_id,s.name,s.status,JSON.stringify(s.input),s.output===null?null:JSON.stringify(s.output),s.error||null,s.duration_ms));
  statements.push(db.prepare('UPDATE executions SET status=?,finished_at=?,output_json=?,error=? WHERE owner_id=? AND id=?').bind(result.status,now(),result.output===null?null:JSON.stringify(result.output),result.error,user.id,id));
  await db.batch(statements);return runDetail(db,user.id,id);
}
export async function handleAPI(request,env){
  const path=new URL(request.url).pathname;
  try{
    // This shared updater relies on the verified owner-private Sites gate and an
    // explicit server flag. Never enable it on a public/shared-audience deployment.
    if(path.startsWith('/api/hooks/')){if(!env.DB)fail(503,'DATABASE_UNAVAILABLE','Database unavailable.');return await receiveWebhook(request,env,readJSON);}
    if(path.startsWith('/api/internal/scheduler/')){if(!env.DB)fail(503,'DATABASE_UNAVAILABLE','Database is unavailable.');const shared=await serviceAPI(request,env,null,{readJSON,startRun:async(db,user,w,b,k)=>{const queued=await enqueueWorkflow(env,user,w,b,k);return {...queued,status:'queued'};}});if(shared){if(path.endsWith('/tick')){await drainQueue(env,executeNode);await cleanupHistory(env);}return shared;}}
    csrf(request);const user=identity(request);
    if(path==='/api/me'&&request.method==='GET')return json({user,authentication:'sites-chatgpt',storage:env.DB?'d1':'unavailable',runtimeOperations:{...runtimeOperations,...runtimeConnectorOps},supportAdmin:supportAdmin(env,user)});
    if(!user)fail(401,'SIGN_IN_REQUIRED','Sign in with ChatGPT to access your workspace.');
    if(!env.DB)fail(503,'DATABASE_UNAVAILABLE','The database binding is not available.');
    if(path==='/api/account/reopen'||path==='/api/account'&&request.method==='GET'){const early=await launchAPI(request,env,user,{readJSON,loadState,writeState});if(early)return early;}
    await assertActiveAccount(env.DB,user.id);
    await ensureAccount(env.DB,user);await assertActiveAccount(env.DB,user.id);
    if(/^\/api\/(account|operations|support)(\/|$)/.test(path)){if(!['GET','HEAD'].includes(request.method))await limitRate(env.DB,user.id,'write',60);const launch=await launchAPI(request,env,user,{readJSON,loadState,writeState});if(launch)return launch;}
    if(/^\/api\/(credentials|oauth|schedules)(\/|$)/.test(path)){
      if(!['GET','HEAD'].includes(request.method))await limitRate(env.DB,user.id,'write',60);
      const service=await serviceAPI(request,env,user,{readJSON,startRun:(db,u,w,b,k)=>startRun(db,u,w,b,k,env)});if(service)return service;
    }
    if(/^\/api\/(webhooks|queue|runs\/[^/]+\/(queue|cancel|retry)|workflows\/[^/]+\/enqueue)(\/|$)/.test(path)){if(!['GET','HEAD'].includes(request.method))await limitRate(env.DB,user.id,'write',60);const delivery=await deliveryAPI(request,env,user,{readJSON,executeCore:executeNode});if(delivery)return delivery;}
    if(path==='/api/state'&&request.method==='GET')return json(await loadState(env.DB,user));
    if(path==='/api/state'&&request.method==='PUT'){await limitRate(env.DB,user.id,'write',60);return json(await writeState(env.DB,user,await readJSON(request)));}
    if(path==='/api/runs'&&request.method==='GET'){
      await env.DB.prepare("UPDATE executions SET status='failed',finished_at=?,error='Execution was interrupted before completion.' WHERE owner_id=? AND status='running' AND started_at<? AND NOT EXISTS(SELECT 1 FROM queue_jobs WHERE queue_jobs.owner_id=executions.owner_id AND queue_jobs.id=executions.id)").bind(now(),user.id,new Date(Date.now()-120000).toISOString()).run();
      const rows=await env.DB.prepare('SELECT id,workflow_id,workflow_name,status,started_at,finished_at,error FROM executions WHERE owner_id=? ORDER BY started_at DESC LIMIT 100').bind(user.id).all();return json({runs:rows.results.map(runSummary)});
    }
    let match=path.match(/^\/api\/runs\/([a-zA-Z0-9_-]{1,100})$/);if(match&&request.method==='GET')return json(await runDetail(env.DB,user.id,match[1]));
    match=path.match(/^\/api\/workflows\/([a-zA-Z0-9_-]{1,100})\/run$/);if(match&&request.method==='POST'){const run=await startRun(env.DB,user,match[1],await readJSON(request,73728),request.headers.get('idempotency-key'),env);return json(run,run.status==='running'?202:200);}
    fail(404,'NOT_FOUND','API route not found.');
  }catch(error){
    if(error instanceof APIError||Number.isInteger(error.status)&&error.code)return json({error:{code:error.code,message:error.message}},error.status);
    const requestId=crypto.randomUUID();console.error('Backend request failed',requestId,error?.name||'Error');
    return json({error:{code:'SERVICE_ERROR',message:'The service could not complete this request.',requestId}},503);
  }
}
export default {async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname.startsWith('/api/')){const response=await handleAPI(request,env);if(response.status===202&&ctx?.waitUntil&&(url.pathname.startsWith('/api/hooks/')||url.pathname.endsWith('/enqueue')||url.pathname.endsWith('/retry'))){const user=identity(request),result=await response.clone().json();if(result.id)ctx.waitUntil(drainQueue(env,executeNode,{id:result.id,...(user?{owner:user.id}:{})}));}return response;}
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
  const assets=typeof STATIC_ASSETS==='undefined'?{}:STATIC_ASSETS;
  let path=url.pathname,entry=assets[path]||assets[path.replace(/\/$/,'')+'/index.html'];
  if(!entry&&assets[path+'/index.html'])return Response.redirect(url.origin+path+'/',301);
  const status=entry?200:404;entry ||= assets['/404.html'];if(!entry)return new Response('Not found',{status:404});
  const data=Uint8Array.from(atob(entry.body),c=>c.charCodeAt(0));
  return new Response(request.method==='HEAD'?null:data,{status,headers:{'Content-Type':entry.type,'Cache-Control':entry.type.includes('html')?'no-store':'public, max-age=300','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
}};
