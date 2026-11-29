export async function api(path,{method='GET',body,key}={}){
  const response=await fetch(path,{method,credentials:'same-origin',headers:{...(body!==undefined?{'Content-Type':'application/json','X-Flow-Request':'1'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  let data;try{data=await response.json();}catch{throw Error('The backend is unavailable. Please try again later.');}
  if(!response.ok){const error=Error(data.error?.message||'Request failed');error.status=response.status;error.code=data.error?.code;throw error;}return data;
}
export const backend={session:null,state:null,runs:[],credentials:[],oauth:{},schedules:[],webhooks:[],dispatcherEnabled:false,account:null,error:null,errorCode:null};
let revision=0,queue=Promise.resolve(),blocked=false;
try{
  backend.session=await api('/api/me');
  if(backend.session.user){const data=await api('/api/state');backend.state=data.state;revision=data.revision;backend.account=await api('/api/account');backend.runs=(await api('/api/runs')).runs;const credentials=await api('/api/credentials');backend.credentials=credentials.credentials;backend.oauth=credentials.oauth;const schedules=await api('/api/schedules');backend.schedules=schedules.schedules;backend.webhooks=(await api('/api/webhooks')).webhooks;backend.dispatcherEnabled=schedules.dispatcherEnabled;}
}catch(e){backend.error=e.message;backend.errorCode=e.code;}
export function persist(state){
  const snapshot=structuredClone({profile:state.profile,workflows:state.workflows,validations:state.validations.slice(-200),connections:state.connections});
  const task=queue.then(async()=>{
    if(blocked)throw Error('Saving is paused after a revision conflict. Export unsaved work and reload.');
    if(!backend.session?.user)throw Error('Sign in with ChatGPT before saving.');
    if(backend.error)throw Error(backend.error);
    try{const result=await api('/api/state',{method:'PUT',body:{expectedRevision:revision,state:snapshot}});revision=result.revision;return result;}
    catch(e){if(e.status===409)blocked=true;throw e;}
  });queue=task.catch(()=>{});return task;
}
