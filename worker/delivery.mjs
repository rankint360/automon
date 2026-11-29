import { assertActiveAccount } from './launch.mjs';
import { conditionMatches } from './conditions.mjs';
import { sealCredential, openCredential, executeExternal } from './services.mjs';

// D1 is the durable source of truth. Background work only accelerates delivery;
// the existing private hourly dispatcher recovers queued and expired leased work.
export class DeliveryError extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const qFail=(status,code,message)=>{throw new DeliveryError(status,code,message);};
const qJSON=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const qNow=()=>new Date().toISOString();
const qId=v=>typeof v==='string'&&/^[\w-]{1,100}$/.test(v);
const qBytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
const qDigest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',v)),n=>n.toString(16).padStart(2,'0')).join('');
const qTerminal=['succeeded','failed','cancelled','needs_review'];
export function retrySafeStep(node){
  return ['manual','filter-items','set-fields','webhook'].includes(node.app)||({
    'google-sheets':['Read rows'],slack:['Find a channel','Read messages'],gmail:['Read a message'],
    notion:['Find a page'],airtable:['Read records'],github:['Read an issue','Read pull requests'],
    postgres:['Select records'],'http-request':['GET a resource','Set request headers'],
    'google-drive':['Find a file','Download a file']
  })[node.app]?.includes(node.operation)===true;
}
async function qDetail(db,owner,id){
  const job=await db.prepare('SELECT status,next_step,attempts,max_attempts,deliveries,available_at,cancel_requested,last_error FROM queue_jobs WHERE owner_id=? AND id=?').bind(owner,id).first();
  if(!job)qFail(404,'JOB_NOT_FOUND','Queued execution not found.');
  const attempts=await db.prepare('SELECT id,started_at,finished_at,status,step_index,error FROM queue_attempts WHERE owner_id=? AND job_id=? ORDER BY started_at DESC LIMIT 50').bind(owner,id).all();
  return {...job,attemptHistory:attempts.results};
}
export async function enqueueWorkflow(env,user,workflowId,body,key,{event=null}={}){
  const db=env.DB;await assertActiveAccount(db,user.id);if(!qId(key))qFail(400,'IDEMPOTENCY_REQUIRED','Send a valid Idempotency-Key.');
  const input=Object.hasOwn(body,'input')?body.input:{};
  if(qBytes(input)>65536)qFail(413,'INPUT_TOO_LARGE','Execution input exceeds 64 KB.');
  const existing=await db.prepare('SELECT id,workflow_id,input_json FROM executions WHERE owner_id=? AND request_key=?').bind(user.id,key).first();
  if(existing){if(existing.workflow_id!==workflowId||existing.input_json!==JSON.stringify(input))qFail(409,'IDEMPOTENCY_REUSE','Request key already belongs to different input or workflow.');return {id:existing.id,duplicate:true};}
  const row=await db.prepare('SELECT data_json FROM workflows WHERE owner_id=? AND id=?').bind(user.id,workflowId).first();
  if(!row)qFail(404,'WORKFLOW_NOT_FOUND','Owned workflow not found.');
  const workflow=JSON.parse(row.data_json);if(workflow.archived||!workflow.nodes.length)qFail(409,'WORKFLOW_NOT_RUNNABLE','Restore the workflow and add a step before queuing.');
  const count=await db.prepare("SELECT count(*) AS n FROM queue_jobs WHERE owner_id=? AND status NOT IN ('succeeded','failed','cancelled','needs_review')").bind(user.id).first();
  if(count.n>=100)qFail(429,'QUEUE_FULL','At most 100 pending jobs per account.');
  const id=crypto.randomUUID(),time=qNow();
  // Unique request key is the transaction guard, including concurrent redelivery.
  const queries=[db.prepare("INSERT OR IGNORE INTO executions(owner_id,id,workflow_id,workflow_name,request_key,status,started_at,input_json) SELECT ?,?,?,?,?,'queued',?,? WHERE (SELECT count(*) FROM queue_jobs WHERE owner_id=? AND status NOT IN ('succeeded','failed','cancelled','needs_review'))<100 AND NOT EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state<>'active')").bind(user.id,id,workflowId,workflow.name,key,time,JSON.stringify(input),user.id,user.id),
    db.prepare("INSERT INTO queue_jobs(owner_id,id,workflow_json,output_json,total_bytes,available_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM executions WHERE owner_id=? AND id=?)").bind(user.id,id,JSON.stringify(workflow),JSON.stringify(input),qBytes(input),Date.now(),time,user.id,id)];
  if(event)queries.push(db.prepare('INSERT INTO webhook_events(endpoint_id,event_id,payload_hash,owner_id,execution_id,received_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM executions WHERE owner_id=? AND id=?)').bind(event.endpoint,event.id,event.hash,user.id,id,time,user.id,id));
  await db.batch(queries);
  const saved=await db.prepare('SELECT id FROM executions WHERE owner_id=? AND request_key=?').bind(user.id,key).first();if(!saved){await assertActiveAccount(db,user.id);qFail(429,'QUEUE_FULL','At most 100 pending jobs per account.');}return {id:saved.id,duplicate:saved.id!==id};
}
async function qFinish(env,row,token,status,error=null){
  const db=env.DB,time=qNow();
  // Terminal state, execution result and attempt audit commit atomically.
  const updated=await db.batch([
    db.prepare('UPDATE queue_jobs SET status=?,last_error=?,lease_until=0,active_step=NULL,updated_at=? WHERE owner_id=? AND id=? AND lease_token=? AND status=\'running\'').bind(status,error,time,row.owner_id,row.id,token),
    db.prepare('UPDATE executions SET status=?,finished_at=?,output_json=CASE WHEN ?=\'succeeded\' THEN (SELECT output_json FROM queue_jobs WHERE owner_id=? AND id=?) ELSE NULL END,error=? WHERE owner_id=? AND id=? AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status=?)').bind(status,time,status,row.owner_id,row.id,error,row.owner_id,row.id,row.owner_id,row.id,token,status),
    db.prepare('UPDATE queue_attempts SET status=?,finished_at=?,error=? WHERE owner_id=? AND job_id=? AND id=? AND status=\'running\'').bind(status,time,error,row.owner_id,row.id,token)
  ]);return Boolean(updated[0].meta.changes);
}
async function qDefer(env,row,token,error,retryable){
  const n=row.attempts+1;
  if(!retryable||n>=row.max_attempts)return qFinish(env,row,token,'failed',error);
  const available=Date.now()+Math.min(3600000,30000*2**(n-1));
  await env.DB.batch([
    env.DB.prepare("UPDATE queue_jobs SET status='retry_wait',attempts=?,available_at=?,active_step=NULL,last_error=?,lease_until=0,updated_at=? WHERE owner_id=? AND id=? AND lease_token=? AND status='running'").bind(n,available,error,qNow(),row.owner_id,row.id,token),
    env.DB.prepare("UPDATE executions SET status='retry_wait',error=? WHERE owner_id=? AND id=? AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status='retry_wait')").bind(error,row.owner_id,row.id,row.owner_id,row.id,token),
    env.DB.prepare("UPDATE queue_attempts SET status='retry_wait',finished_at=?,error=? WHERE owner_id=? AND job_id=? AND id=? AND status='running'").bind(qNow(),error,row.owner_id,row.id,token)
  ]);
}
async function qProcess(env,initial,executeCore){
  const db=env.DB,token=crypto.randomUUID(),time=Date.now();
  const claim=await db.prepare("UPDATE queue_jobs SET status='running',lease_token=?,lease_until=?,deliveries=deliveries+1,updated_at=? WHERE owner_id=? AND id=? AND ((status IN ('queued','retry_wait') AND available_at<=?) OR (status='running' AND lease_until<?)) RETURNING *").bind(token,time+180000,qNow(),initial.owner_id,initial.id,time,time).first();
  if(!claim)return false;
  let row=claim;
  await db.batch([
    db.prepare("UPDATE queue_attempts SET status='interrupted',finished_at=?,error='Worker lease expired.' WHERE owner_id=? AND job_id=? AND status='running' AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status='running')").bind(qNow(),row.owner_id,row.id,row.owner_id,row.id,token),
    db.prepare("INSERT INTO queue_attempts(owner_id,job_id,id,started_at,status,step_index) SELECT ?,?,?,?,'running',? WHERE EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status='running')").bind(row.owner_id,row.id,token,qNow(),row.next_step,row.owner_id,row.id,token),
    db.prepare("UPDATE executions SET status='running',finished_at=NULL WHERE owner_id=? AND id=? AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status='running')").bind(row.owner_id,row.id,row.owner_id,row.id,token)
  ]);
  if(row.cancel_requested){await qFinish(env,row,token,'cancelled','Cancellation requested. In-flight effects cannot be undone.');return true;}
  if(row.active_step!==null){
    if(!row.active_safe)await qFinish(env,row,token,'needs_review','Worker interrupted during an external write. Verify the provider outcome before starting another run.');
    else await qDefer(env,row,token,'Worker interrupted during a retry-safe step.',true);
    return true;
  }
  const workflow=JSON.parse(row.workflow_json);
  while(row.next_step<workflow.nodes.length){
    if(Date.now()-time>20000){await db.batch([
      db.prepare("UPDATE queue_jobs SET status='queued',lease_until=0,updated_at=? WHERE owner_id=? AND id=? AND lease_token=? AND status='running'").bind(qNow(),row.owner_id,row.id,token),
      db.prepare("UPDATE executions SET status='queued' WHERE owner_id=? AND id=? AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status='queued')").bind(row.owner_id,row.id,row.owner_id,row.id,token),
      db.prepare("UPDATE queue_attempts SET status='yielded',finished_at=? WHERE owner_id=? AND job_id=? AND id=?").bind(qNow(),row.owner_id,row.id,token)
    ]);return true;}
    const node=workflow.nodes[row.next_step],shouldRun=conditionMatches(node.when,JSON.parse(row.output_json)),safe=!shouldRun||retrySafeStep(node),started=Date.now();
    await assertActiveAccount(db,row.owner_id);
    const armed=await db.prepare("UPDATE queue_jobs SET active_step=?,active_safe=?,updated_at=? WHERE owner_id=? AND id=? AND lease_token=? AND status='running' AND cancel_requested=0 AND lease_until>? RETURNING *").bind(row.next_step,Number(safe),qNow(),row.owner_id,row.id,token,Date.now()).first();
    if(!armed){const live=await db.prepare('SELECT cancel_requested,lease_token FROM queue_jobs WHERE owner_id=? AND id=?').bind(row.owner_id,row.id).first();if(live?.cancel_requested&&live.lease_token===token)await qFinish(env,row,token,'cancelled','Cancellation requested.');return true;}
    const input=JSON.parse(row.output_json);let output;
    try{
      output=!shouldRun?structuredClone(input):['manual','filter-items','set-fields','webhook'].includes(node.app)?executeCore(node,input):await executeExternal(env,row.owner_id,node,input);
      if(qBytes(output)>65536||row.total_bytes+qBytes(input)+qBytes(output)>262144)qFail(400,'OUTPUT_LIMIT','Execution data exceeds the allowed budget.');
    }catch(error){
      const live=await db.prepare('SELECT cancel_requested,lease_token FROM queue_jobs WHERE owner_id=? AND id=?').bind(row.owner_id,row.id).first();
      if(live?.lease_token!==token)return true;
      if(live.cancel_requested)await qFinish(env,row,token,'cancelled','Cancellation requested. Provider outcome may need review.');
      else if(!safe&&(error.effectUncertain||['OUTPUT_LIMIT','PROVIDER_RESPONSE_LIMIT'].includes(error.code)||!error.code))await qFinish(env,row,token,'needs_review','External write outcome is uncertain. Verify the provider before starting another run.');
      else await qDefer(env,row,token,error.message||'Step failed.',safe&&(error.retryable===true||['REFRESH_BUSY','PROVIDER_UNAVAILABLE'].includes(error.code)));
      return true;
    }
    const total=row.total_bytes+qBytes(input)+qBytes(output);
    const saved=await db.batch([
      db.prepare("INSERT INTO execution_steps(owner_id,execution_id,step_index,node_id,name,status,input_json,output_json,error,duration_ms) SELECT ?,?,?,?,?,?,?,?,NULL,? WHERE EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=? AND status='running' AND next_step=? AND lease_until>?)").bind(row.owner_id,row.id,row.next_step,node.id,node.name,shouldRun?'succeeded':'skipped',JSON.stringify(input),JSON.stringify(output),Date.now()-started,row.owner_id,row.id,token,row.next_step,Date.now()),
      db.prepare("UPDATE queue_jobs SET next_step=next_step+1,output_json=?,total_bytes=?,attempts=0,active_step=NULL,last_error=NULL,updated_at=? WHERE owner_id=? AND id=? AND lease_token=? AND status='running' AND next_step=? AND lease_until>?").bind(JSON.stringify(output),total,qNow(),row.owner_id,row.id,token,row.next_step,Date.now())
    ]);
    if(!saved[1].meta.changes)return true;
    row=await db.prepare('SELECT * FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=?').bind(row.owner_id,row.id,token).first();
    if(row.cancel_requested){await qFinish(env,row,token,'cancelled','Cancellation requested. Completed provider effects were not rolled back.');return true;}
  }
  await qFinish(env,row,token,'succeeded');return true;
}
export async function drainQueue(env,executeCore,{owner=null,id=null,limit=5}={}){
  const clauses=["((status IN ('queued','retry_wait') AND available_at<=?) OR (status='running' AND lease_until<?))"],args=[Date.now(),Date.now()];
  if(owner){clauses.push('owner_id=?');args.push(owner);}if(id){clauses.push('id=?');args.push(id);}
  const rows=await env.DB.prepare('SELECT owner_id,id FROM queue_jobs WHERE '+clauses.join(' AND ')+' ORDER BY available_at LIMIT ?').bind(...args,Math.min(5,limit)).all();
  const start=Date.now();let claimed=0;
  for(const row of rows.results){if(Date.now()-start>20000)break;try{if(await qProcess(env,row,executeCore))claimed++;}catch{console.error('Queue delivery interrupted; lease recovery will reconcile the job.');}}
  return {claimed};
}

export async function receiveWebhook(request,env,readJSON){
  const match=new URL(request.url).pathname.match(/^\/api\/hooks\/([\w-]{1,100})$/);
  if(!match||request.method!=='POST')qFail(405,'WEBHOOK_POST_REQUIRED','Use POST for webhook delivery.');
  const endpoint=await env.DB.prepare('SELECT * FROM webhook_endpoints WHERE id=? AND enabled=1').bind(match[1]).first();
  if(!endpoint)qFail(404,'WEBHOOK_UNAVAILABLE','Webhook is unavailable.');
  const timestamp=request.headers.get('x-flow-timestamp'),event=request.headers.get('x-flow-event-id'),sig=request.headers.get('x-flow-signature');
  if(!/^\d{10}$/.test(timestamp||'')||Math.abs(Date.now()/1000-Number(timestamp))>300||!qId(event)||!/^sha256=[0-9a-f]{64}$/.test(sig||''))qFail(401,'WEBHOOK_AUTH_FAILED','Invalid or expired webhook signature.');
  // readJSON enforces streaming size, UTF-8, object shape and reserved key limits.
  const rawBody={},input=await readJSON(request,65536,rawBody),raw=rawBody.bytes;
  const secret=await openCredential(env,{...endpoint,provider:'webhook'});
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret.token),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const prefix=new TextEncoder().encode(timestamp+'.'+event+'.'),payload=new Uint8Array(prefix.length+raw.length);payload.set(prefix);payload.set(raw,prefix.length);
  const signature=Uint8Array.from(sig.slice(7).match(/../g),v=>parseInt(v,16));
  if(!await crypto.subtle.verify('HMAC',key,signature,payload))qFail(401,'WEBHOOK_AUTH_FAILED','Invalid or expired webhook signature.');
  const hash=await qDigest(raw),previous=await env.DB.prepare('SELECT payload_hash,execution_id FROM webhook_events WHERE endpoint_id=? AND event_id=?').bind(endpoint.id,event).first();
  if(previous){if(previous.payload_hash!==hash)qFail(409,'EVENT_REUSE','Event ID was used with different content.');return qJSON({id:previous.execution_id,duplicate:true},202);}
  // Bound authenticated deliveries without storing signature material.
  const bucket='hook:'+Math.floor(Date.now()/60000);const rate=await env.DB.prepare('INSERT INTO rate_limits(owner_id,bucket,used) VALUES(?,?,1) ON CONFLICT(owner_id,bucket) DO UPDATE SET used=used+1 RETURNING used').bind(endpoint.owner_id,bucket).first();
  if(rate.used>60)qFail(429,'WEBHOOK_RATE_LIMIT','Webhook delivery rate exceeded.');
  await env.DB.prepare("DELETE FROM rate_limits WHERE owner_id=? AND bucket LIKE 'hook:%' AND bucket<>?").bind(endpoint.owner_id,bucket).run();
  const requestKey='hook_'+(await qDigest(new TextEncoder().encode(endpoint.id+':'+event))).slice(0,64);
  const result=await enqueueWorkflow(env,{id:endpoint.owner_id},endpoint.workflow_id,{input},requestKey,{event:{endpoint:endpoint.id,id:event,hash}});
  const accepted=await env.DB.prepare('SELECT payload_hash FROM webhook_events WHERE endpoint_id=? AND event_id=?').bind(endpoint.id,event).first();
  if(accepted?.payload_hash!==hash)qFail(409,'EVENT_REUSE','Event ID was used with different content.');
  return qJSON(result,202);
}
export async function deliveryAPI(request,env,user,{readJSON,executeCore}){
  const path=new URL(request.url).pathname,db=env.DB;let match;
  if(path==='/api/webhooks'&&request.method==='GET'){
    const rows=await db.prepare('SELECT id,workflow_id,label,enabled,revision,created_at FROM webhook_endpoints WHERE owner_id=? ORDER BY created_at DESC').bind(user.id).all();return qJSON({webhooks:rows.results});
  }
  if(path==='/api/webhooks'&&request.method==='POST'){
    const body=await readJSON(request,4096);if(!qId(body.workflowId)||typeof body.label!=='string'||!body.label.trim()||body.label.length>100)qFail(400,'WEBHOOK_CONFIG','Provide a workflow and label.');
    const w=await db.prepare('SELECT data_json FROM workflows WHERE owner_id=? AND id=?').bind(user.id,body.workflowId).first();if(!w||JSON.parse(w.data_json).archived)qFail(404,'WORKFLOW_NOT_FOUND','Active owned workflow not found.');
    const count=await db.prepare('SELECT count(*) AS n FROM webhook_endpoints WHERE owner_id=?').bind(user.id).first();if(count.n>=50)qFail(400,'WEBHOOK_LIMIT','At most 50 webhook endpoints.');
    const id=crypto.randomUUID(),secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
    const encrypted=await sealCredential(env,user.id,id,'webhook',{token:secret});
    await db.prepare('INSERT INTO webhook_endpoints(id,owner_id,workflow_id,label,ciphertext,iv,key_version,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(id,user.id,body.workflowId,body.label.trim(),encrypted.ciphertext,encrypted.iv,encrypted.key_version,qNow()).run();
    return qJSON({id,path:'/api/hooks/'+id,secret,enabled:false},201);
  }
  match=path.match(/^\/api\/webhooks\/([\w-]{1,100})$/);
  if(match&&request.method==='PATCH'){
    const body=await readJSON(request,4096);if(typeof body.enabled!=='boolean'||!Number.isSafeInteger(body.revision))qFail(400,'REVISION_REQUIRED','Provide enabled and revision.');
    const r=await db.prepare('UPDATE webhook_endpoints SET enabled=?,revision=revision+1 WHERE owner_id=? AND id=? AND revision=?').bind(Number(body.enabled),user.id,match[1],body.revision).run();if(!r.meta.changes)qFail(409,'WEBHOOK_CONFLICT','Webhook changed or is not owned by this account.');return qJSON({updated:true});
  }
  match=path.match(/^\/api\/workflows\/([\w-]{1,100})\/enqueue$/);
  if(match&&request.method==='POST')return qJSON(await enqueueWorkflow(env,user,match[1],await readJSON(request,73728),request.headers.get('idempotency-key')),202);
  match=path.match(/^\/api\/runs\/([\w-]{1,100})\/(queue|cancel|retry)$/);
  if(match){const [,id,action]=match;
    if(action==='queue'&&request.method==='GET')return qJSON(await qDetail(db,user.id,id));
    if(action==='cancel'&&request.method==='POST'){
      await readJSON(request,4096);const row=await db.prepare('SELECT status FROM queue_jobs WHERE owner_id=? AND id=?').bind(user.id,id).first();if(!row)qFail(404,'JOB_NOT_FOUND','Queued execution not found.');if(qTerminal.includes(row.status))return qJSON({status:row.status,terminal:true});
      await db.batch([
        db.prepare("UPDATE queue_jobs SET cancel_requested=1,status=CASE WHEN status='running' THEN status ELSE 'cancelled' END,updated_at=? WHERE owner_id=? AND id=? AND status NOT IN ('succeeded','failed','cancelled','needs_review')").bind(qNow(),user.id,id),
        db.prepare("UPDATE executions SET status='cancelled',finished_at=?,error='Cancelled before another step started.' WHERE owner_id=? AND id=? AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND status='cancelled')").bind(qNow(),user.id,id,user.id,id)
      ]);return qJSON({cancellationRequested:true});
    }
    if(action==='retry'&&request.method==='POST'){
      await readJSON(request,4096);const token=crypto.randomUUID();const r=await db.prepare("UPDATE queue_jobs SET status='queued',attempts=0,cancel_requested=0,active_step=NULL,available_at=?,lease_token=?,lease_until=0,last_error=NULL,updated_at=? WHERE owner_id=? AND id=? AND status='failed'").bind(Date.now(),token,qNow(),user.id,id).run();if(!r.meta.changes)qFail(409,'RETRY_UNAVAILABLE','Only a failed owned queued execution can be retried. Uncertain writes require provider review.');
      await db.prepare("UPDATE executions SET status='queued',error=NULL,finished_at=NULL WHERE owner_id=? AND id=? AND EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND id=? AND lease_token=?)").bind(user.id,id,user.id,id,token).run();return qJSON({id,queued:true},202);
    }
  }
  if(path==='/api/queue/process'&&request.method==='POST'){await readJSON(request,4096);return qJSON(await drainQueue(env,executeCore,{owner:user.id}));}
  return null;
}
