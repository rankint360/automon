export class LaunchError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
const lFail=(status,code,message)=>{throw new LaunchError(status,code,message);};
const lNow=()=>new Date().toISOString();
const lJSON=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const lId=v=>typeof v==='string'&&/^[\w-]{1,100}$/.test(v);
const lText=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export const supportAdmin=(env,user)=>(env.SUPPORT_ADMIN_IDS||'').split(',').map(v=>v.trim()).filter(Boolean).includes(user?.id);
export async function assertActiveAccount(db,owner){const row=await db.prepare('SELECT state FROM account_controls WHERE owner_id=?').bind(owner).first();if(row&&row.state!=='active')lFail(410,'ACCOUNT_DELETED','Workspace data was deleted. Start a new workspace explicitly to continue.');}
export async function auditEvent(db,owner,action){await db.prepare('INSERT INTO audit_events(owner_id,id,action,created_at) VALUES(?,?,?,?)').bind(owner,crypto.randomUUID(),action,lNow()).run();}
const activeSQL="NOT EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state<>'active')";
async function control(db,owner){return await db.prepare('SELECT state,retention_days,revision,updated_at FROM account_controls WHERE owner_id=?').bind(owner).first()||{state:'active',retention_days:30,revision:0};}
async function deleteWorkspace(db,user,body){
  if(body.confirmation!=='DELETE MY DATA')lFail(400,'CONFIRMATION_REQUIRED','Type DELETE MY DATA to confirm permanent workspace deletion.');
  const token=crypto.randomUUID(),time=lNow(),recent=new Date(Date.now()-180000).toISOString();
  const busy="EXISTS(SELECT 1 FROM queue_jobs WHERE owner_id=? AND status='running') OR EXISTS(SELECT 1 FROM executions WHERE owner_id=? AND status='running' AND started_at>?)";
  const queries=[db.prepare(`UPDATE account_controls SET state='deleting',delete_token=?,updated_at=? WHERE owner_id=? AND state='active' AND NOT (${busy})`).bind(token,time,user.id,user.id,user.id,recent)];
  const guard="EXISTS(SELECT 1 FROM account_controls WHERE owner_id=? AND state='deleting' AND delete_token=?)";
  // Delete child records first. This transaction also prevents new queue claims.
  for(const table of ['support_messages','support_requests','audit_events','webhook_events','queue_attempts','queue_jobs','schedule_fires','schedules','webhook_endpoints','oauth_states','credentials','execution_steps','executions','validations','connections','workflows','workspaces','rate_limits'])queries.push(db.prepare(`DELETE FROM ${table} WHERE owner_id=? AND ${guard}`).bind(user.id,user.id,token));
  queries.push(db.prepare(`DELETE FROM users WHERE id=? AND ${guard}`).bind(user.id,user.id,token));
  queries.push(db.prepare("UPDATE account_controls SET state='deleted',retention_days=30,revision=revision+1,delete_token=NULL,updated_at=? WHERE owner_id=? AND delete_token=?").bind(time,user.id,token));
  const result=await db.batch(queries);if(!result[0].meta.changes)lFail(409,'DELETE_BUSY','Cancel or finish running executions before deleting workspace data.');
  return {deleted:true,identityAccountDeleted:false,minimalReceiptRetained:true};
}
export async function cleanupHistory(env,owner=null){
  const db=env.DB,owners=owner?[{id:owner}]:(await db.prepare("SELECT u.id FROM users u LEFT JOIN account_controls a ON a.owner_id=u.id WHERE a.state IS NULL OR a.state='active' ORDER BY COALESCE(a.last_cleanup,0) LIMIT 5").all()).results;
  let removed=0;
  for(const user of owners){
    await assertActiveAccount(db,user.id);const settings=await control(db,user.id),cutoff=new Date(Date.now()-settings.retention_days*86400000).toISOString();
    const eligible="SELECT e.id FROM executions e WHERE e.owner_id=? AND e.status IN ('succeeded','failed','cancelled') AND e.finished_at<? AND NOT EXISTS(SELECT 1 FROM queue_jobs q WHERE q.owner_id=e.owner_id AND q.id=e.id AND q.status NOT IN ('succeeded','failed','cancelled')) ORDER BY e.finished_at LIMIT 50";
    const ids=(await db.prepare(eligible).bind(user.id,cutoff).all()).results.map(v=>v.id);
    if(ids.length){const placeholders=ids.map(()=>'?').join(','),select=`SELECT id FROM executions WHERE owner_id=? AND id IN (${placeholders}) AND status IN ('succeeded','failed','cancelled') AND finished_at<?`,args=[user.id,...ids,cutoff];
      const queries=[];for(const [table,column]of [['webhook_events','execution_id'],['queue_attempts','job_id'],['schedule_fires','execution_id'],['queue_jobs','id']])queries.push(db.prepare(`DELETE FROM ${table} WHERE owner_id=? AND ${column} IN (${select})`).bind(user.id,...args));
      queries.push(db.prepare(`DELETE FROM executions WHERE owner_id=? AND id IN (${select})`).bind(user.id,...args));
      const results=await db.batch(queries);removed+=results.at(-1).meta.changes;
    }
    await db.batch([
      db.prepare('INSERT INTO account_controls(owner_id,updated_at,last_cleanup) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET last_cleanup=excluded.last_cleanup').bind(user.id,lNow(),Date.now()),
      db.prepare('DELETE FROM audit_events WHERE owner_id=? AND created_at<?').bind(user.id,new Date(Date.now()-90*86400000).toISOString())
    ]);
  }
  return {removed,accounts:owners.length};
}
async function supportDetail(env,user,id){
  const row=await env.DB.prepare('SELECT owner_id,id,subject,status,revision,created_at,updated_at FROM support_requests WHERE id=?'+(supportAdmin(env,user)?'':' AND owner_id=?')).bind(...(supportAdmin(env,user)?[id]:[id,user.id])).first();
  if(!row)lFail(404,'SUPPORT_NOT_FOUND','Support request not found.');const messages=await env.DB.prepare('SELECT id,author,body,created_at FROM support_messages WHERE owner_id=? AND request_id=? ORDER BY created_at,id').bind(row.owner_id,id).all();return {...row,messages:messages.results};
}
export async function launchAPI(request,env,user,ctx){
  const url=new URL(request.url),path=url.pathname,db=env.DB;let match;
  if(path==='/api/account'&&request.method==='GET')return lJSON(await control(db,user.id));
  if(path==='/api/account/reopen'&&request.method==='POST'){
    const body=await ctx.readJSON(request,4096);if(body.confirmation!=='START NEW')lFail(400,'CONFIRMATION_REQUIRED','Confirm START NEW.');
    const r=await db.prepare("UPDATE account_controls SET state='active',revision=revision+1,updated_at=? WHERE owner_id=? AND state='deleted'").bind(lNow(),user.id).run();if(!r.meta.changes)lFail(409,'REOPEN_UNAVAILABLE','This workspace is not deleted.');return lJSON({reopened:true});
  }
  await assertActiveAccount(db,user.id);
  if(path==='/api/account'&&request.method==='PATCH'){
    const body=await ctx.readJSON(request,4096);if(!Number.isInteger(body.retentionDays)||body.retentionDays<7||body.retentionDays>365||!Number.isSafeInteger(body.revision))lFail(400,'RETENTION_INVALID','Use 7–365 retention days and the current revision.');
    const r=await db.prepare("UPDATE account_controls SET retention_days=?,revision=revision+1,updated_at=? WHERE owner_id=? AND revision=? AND state='active'").bind(body.retentionDays,lNow(),user.id,body.revision).run();if(!r.meta.changes)lFail(409,'REVISION_CONFLICT','Account controls changed. Refresh before saving.');await auditEvent(db,user.id,'retention.updated');return lJSON({updated:true});
  }
  if(path==='/api/account'&&request.method==='DELETE')return lJSON(await deleteWorkspace(db,user,await ctx.readJSON(request,4096)));
  if(path==='/api/account/export'&&request.method==='GET'){
    const state=await ctx.loadState(db,user);const metadata=await db.batch([
      db.prepare('SELECT id,provider,label,revoked FROM credentials WHERE owner_id=?').bind(user.id),db.prepare('SELECT id,workflow_id,interval_minutes,enabled FROM schedules WHERE owner_id=?').bind(user.id),db.prepare('SELECT id,workflow_id,label,enabled FROM webhook_endpoints WHERE owner_id=?').bind(user.id)
    ]);return lJSON({format:'flow-workspace-v2',exportedAt:lNow(),workspace:state.state,metadata:{credentials:metadata[0].results,schedules:metadata[1].results,webhooks:metadata[2].results},excluded:['credential secrets','webhook signing keys','execution payloads','support messages']});
  }
  if(path==='/api/account/import'&&request.method==='POST'){
    const body=await ctx.readJSON(request,600000),backup=body.backup;if(!backup||!['flow-workspace-v1','flow-workspace-v2'].includes(backup.format))lFail(400,'BACKUP_FORMAT','Choose a supported workspace backup.');
    const workspace=structuredClone(backup.format==='flow-workspace-v2'?backup.workspace:backup);if(!Array.isArray(workspace?.workflows))lFail(400,'BACKUP_FORMAT','Backup has no workflow collection.');
    for(const workflow of workspace.workflows){if(!workflow||!Array.isArray(workflow.nodes))lFail(400,'BACKUP_FORMAT','Each workflow needs a node array.');for(const node of workflow.nodes){if(!node||typeof node!=='object'||Array.isArray(node))lFail(400,'BACKUP_FORMAT','Each step must be an object.');delete node.credentialId;}}
    const saved=await ctx.writeState(db,user,{expectedRevision:body.expectedRevision,state:workspace,restoreControl:true});await auditEvent(db,user.id,'workspace.restored');return lJSON({...saved,triggersPaused:true,credentialReferencesCleared:true});
  }
  if(path==='/api/account/history-export'&&request.method==='GET'){
    const cursor=url.searchParams.get('before')||'9999';if(cursor.length>100)lFail(400,'CURSOR_INVALID','Invalid history cursor.');
    const rows=(await db.prepare('SELECT * FROM executions WHERE owner_id=? AND (started_at||\':\'||id)<? ORDER BY started_at DESC,id DESC LIMIT 10').bind(user.id,cursor).all()).results;
    const executions=[];for(const row of rows){const steps=await db.prepare('SELECT step_index,node_id,name,status,input_json,output_json,error,duration_ms FROM execution_steps WHERE owner_id=? AND execution_id=? ORDER BY step_index').bind(user.id,row.id).all();executions.push({...row,owner_id:undefined,request_key:undefined,input:JSON.parse(row.input_json),output:row.output_json?JSON.parse(row.output_json):null,input_json:undefined,output_json:undefined,steps:steps.results.map(v=>({...v,input:JSON.parse(v.input_json),output:v.output_json?JSON.parse(v.output_json):null,input_json:undefined,output_json:undefined}))});}
    return lJSON({format:'flow-history-v1',executions,nextCursor:rows.length===10?rows.at(-1).started_at+':'+rows.at(-1).id:null});
  }
  if(path==='/api/account/cleanup'&&request.method==='POST'){await ctx.readJSON(request,4096);const result=await cleanupHistory(env,user.id);await auditEvent(db,user.id,'history.cleaned');return lJSON(result);}
  if(path==='/api/operations'&&request.method==='GET'){
    const rows=await db.batch([
      db.prepare('SELECT status,count(*) AS count FROM executions WHERE owner_id=? GROUP BY status').bind(user.id),db.prepare('SELECT status,count(*) AS count FROM queue_jobs WHERE owner_id=? GROUP BY status').bind(user.id),
      db.prepare("SELECT id,workflow_name,status,error,started_at FROM executions WHERE owner_id=? AND status IN ('failed','needs_review') ORDER BY started_at DESC LIMIT 10").bind(user.id),
      db.prepare('SELECT id,started_at,completed,failed FROM scheduler_ticks ORDER BY started_at DESC LIMIT 1'),db.prepare('SELECT action,created_at FROM audit_events WHERE owner_id=? ORDER BY created_at DESC LIMIT 30').bind(user.id)
    ]);const heartbeat=rows[3].results[0]||null;
    return lJSON({runs:rows[0].results,queue:rows[1].results,recentFailures:rows[2].results,heartbeat,dispatcherStale:!heartbeat||Date.now()-Date.parse(heartbeat.started_at)>7200000,dispatcherEnabled:env.PRIVATE_SCHEDULER_ENABLED==='true',vaultConfigured:Boolean(env['VAULT_KEY_V'+(env.VAULT_KEY_VERSION||'1')]),supportAdmin:supportAdmin(env,user),audit:rows[4].results,billing:'parked'});
  }
  if(path==='/api/support'&&request.method==='GET'){
    const inbox=url.searchParams.get('inbox')==='1';if(inbox&&!supportAdmin(env,user))lFail(403,'SUPPORT_FORBIDDEN','Operator access is required.');
    const rows=await db.prepare('SELECT id,subject,status,revision,created_at,updated_at FROM support_requests'+(inbox?'':' WHERE owner_id=?')+' ORDER BY updated_at DESC LIMIT 50').bind(...(inbox?[]:[user.id])).all();return lJSON({requests:rows.results,operator:supportAdmin(env,user),emailDelivery:false});
  }
  if(path==='/api/support'&&request.method==='POST'){
    const body=await ctx.readJSON(request,8192),key=request.headers.get('idempotency-key');if(!lText(body.subject,200)||!lText(body.message,4000)||!lId(key))lFail(400,'SUPPORT_INVALID','Provide a subject, message and unique request key.');
    const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([body.subject.trim(),body.message.trim()])))),n=>n.toString(16).padStart(2,'0')).join('');
    const old=await db.prepare('SELECT id,subject,fingerprint FROM support_requests WHERE owner_id=? AND request_key=?').bind(user.id,key).first();if(old){if(old.fingerprint!==fingerprint)lFail(409,'IDEMPOTENCY_REUSE','Request key already belongs to another support request.');return lJSON({id:old.id,duplicate:true},201);}
    const id=crypto.randomUUID(),time=lNow();const result=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO support_requests(owner_id,id,subject,request_key,fingerprint,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ${activeSQL} AND (SELECT count(*) FROM support_requests WHERE owner_id=?)<50`).bind(user.id,id,body.subject.trim(),key,fingerprint,time,time,user.id,user.id),
      db.prepare('INSERT INTO support_messages(owner_id,request_id,id,author,body,created_at) SELECT ?,?,?,\'customer\',?,? WHERE EXISTS(SELECT 1 FROM support_requests WHERE owner_id=? AND id=?)').bind(user.id,id,crypto.randomUUID(),body.message.trim(),time,user.id,id)
    ]);if(!result[0].meta.changes){const existing=await db.prepare('SELECT id,fingerprint FROM support_requests WHERE owner_id=? AND request_key=?').bind(user.id,key).first();if(existing){if(existing.fingerprint!==fingerprint)lFail(409,'IDEMPOTENCY_REUSE','Request key already belongs to another support request.');return lJSON({id:existing.id,duplicate:true},201);}lFail(429,'SUPPORT_LIMIT','At most 50 stored support requests per account.');}return lJSON({id},201);
  }
  match=path.match(/^\/api\/support\/([\w-]{1,100})(\/messages)?$/);
  if(match){const row=await supportDetail(env,user,match[1]);
    if(request.method==='GET'&&!match[2])return lJSON({...row,owner_id:undefined});
    if(request.method==='POST'&&match[2]){
      const body=await ctx.readJSON(request,8192);if(!lText(body.message,4000)||!Number.isSafeInteger(body.revision))lFail(400,'SUPPORT_INVALID','Provide a message and current revision.');if(row.messages.length>=50)lFail(429,'MESSAGE_LIMIT','At most 50 messages per request.');
      const admin=supportAdmin(env,user)&&row.owner_id!==user.id,token=crypto.randomUUID(),time=lNow();const results=await db.batch([
        db.prepare("UPDATE support_requests SET status=?,revision=revision+1,write_token=?,updated_at=? WHERE owner_id=? AND id=? AND revision=? AND (SELECT count(*) FROM support_messages WHERE owner_id=? AND request_id=?)<50").bind(admin?'answered':'open',token,time,row.owner_id,row.id,body.revision,row.owner_id,row.id),
        db.prepare('INSERT INTO support_messages(owner_id,request_id,id,author,body,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM support_requests WHERE owner_id=? AND id=? AND write_token=?)').bind(row.owner_id,row.id,crypto.randomUUID(),admin?'support':'customer',body.message.trim(),time,row.owner_id,row.id,token)
      ]);if(!results[0].meta.changes)lFail(409,'REVISION_CONFLICT','Support conversation changed. Refresh before replying.');return lJSON({replied:true});
    }
    if(request.method==='PATCH'&&!match[2]){const body=await ctx.readJSON(request,4096);if(!['open','closed'].includes(body.status)||!Number.isSafeInteger(body.revision))lFail(400,'SUPPORT_INVALID','Choose open or closed and provide the current revision.');const result=await db.prepare('UPDATE support_requests SET status=?,revision=revision+1,updated_at=? WHERE owner_id=? AND id=? AND revision=?').bind(body.status,lNow(),row.owner_id,row.id,body.revision).run();if(!result.meta.changes)lFail(409,'REVISION_CONFLICT','Support conversation changed.');return lJSON({updated:true});}
  }
  return null;
}
