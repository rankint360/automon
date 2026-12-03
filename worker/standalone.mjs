// Independent ingress. Sites identity headers are never accepted from callers.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import runtime, { executeNode } from './runtime.mjs';
import { dispatchSchedules } from './services.mjs';
import { enqueueWorkflow, drainQueue } from './delivery.mjs';
import { cleanupHistory } from './launch.mjs';

const keysets = new Map();
const reply = (code, status) => Response.json({error:{code,message:code === 'SIGN_IN_REQUIRED' ? 'Sign in to Taskento to access your workspace.' : 'Hosting configuration or authentication is unavailable.'}},{status,headers:{'Cache-Control':'no-store'}});
function configuration(env) {
  const origin = new URL(env.PUBLIC_ORIGIN);
  const issuer = new URL(env.ACCESS_ISSUER);
  if(origin.protocol !== 'https:' || origin.origin !== env.PUBLIC_ORIGIN || issuer.protocol !== 'https:' || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer.hostname) || issuer.origin !== env.ACCESS_ISSUER || !env.ACCESS_AUD) throw Error('Invalid hosting identity configuration');
  return {origin:origin.origin,issuer:issuer.origin};
}
export async function verifiedIdentity(request, env, suppliedKeys) {
  const {issuer} = configuration(env);
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if(!token) return null;
  if(token.length > 16384) throw Error('Invalid token');
  let keys = suppliedKeys || keysets.get(issuer);
  if(!keys) { keys=createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'),{timeoutDuration:5000});keysets.set(issuer,keys); }
  const {payload} = await jwtVerify(token,keys,{issuer,audience:env.ACCESS_AUD,algorithms:['RS256'],requiredClaims:['sub','email','iat','exp'],clockTolerance:5});
  if(payload.type !== 'app' || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 200 || typeof payload.email !== 'string' || !payload.email || payload.email.length > 254 || payload.iat > Date.now()/1000+5) throw Error('Human application identity required');
  // Namespace issuer + subject: email addresses are mutable and are not account IDs.
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(issuer+'\n'+payload.sub));
  return {id:'access_'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''),email:payload.email,name:payload.email.split('@')[0]};
}
function secure(response) {
  const headers=new Headers(response.headers);
  headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','same-origin');
  headers.set('X-Frame-Options','DENY');headers.set('Strict-Transport-Security','max-age=31536000');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export function createStandalone(verify=verifiedIdentity) {
  return {
    async fetch(request,env,ctx) {
      const url=new URL(request.url);
      let config;try{config=configuration(env);}catch{return secure(reply('HOSTING_NOT_CONFIGURED',503));}
      // Reject alternate origins rather than accepting credentials through previews/workers.dev.
      if(url.origin !== config.origin) return secure(reply('HOST_NOT_ALLOWED',421));
      if(url.pathname === '/healthz') return secure(Response.json({service:'Taskento',status:'ok',billing:'parked'},{headers:{'Cache-Control':'no-store'}}));
      if(url.pathname.startsWith('/api/internal/')) return secure(reply('NOT_FOUND',404));
      if(url.pathname === '/signout-with-chatgpt' || url.pathname === '/auth/logout') return secure(Response.redirect(config.origin+'/cdn-cgi/access/logout',302));
      if(url.pathname === '/signin-with-chatgpt') return secure(Response.redirect(config.origin+'/auth/login'+url.search,302));
      const hook=url.pathname.startsWith('/api/hooks/');
      if(hook && env.PUBLIC_WEBHOOKS_ENABLED !== 'true') return secure(reply('WEBHOOK_INGRESS_DISABLED',404));
      const needsIdentity=!hook && (url.pathname.startsWith('/api/') || url.pathname === '/app' || url.pathname.startsWith('/app/') || url.pathname === '/onboarding' || url.pathname.startsWith('/onboarding/') || url.pathname === '/auth/login');
      let user=null;
      if(needsIdentity) {
        try{user=await verify(request,env);}catch{return secure(reply('INVALID_IDENTITY',401));}
        if(!user && url.pathname !== '/api/me') return secure(reply('SIGN_IN_REQUIRED',401));
      }
      if(url.pathname === '/auth/login') {
        const target=url.searchParams.get('return_to')||'/app/';
        let destination;try{destination=new URL(target,config.origin);}catch{destination=new URL('/app/',config.origin);}
        return secure(Response.redirect(destination.origin===config.origin && !target.startsWith('//') ? destination.href : config.origin+'/app/',302));
      }
      if(!url.pathname.startsWith('/api/')) {
        if(!['GET','HEAD'].includes(request.method)) return secure(new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}}));
        return secure(await env.ASSETS.fetch(request));
      }
      const headers=new Headers(request.headers);
      for(const name of [...headers.keys()]) if(name.startsWith('oai-authenticated-')) headers.delete(name);
      if(user) {headers.set('oai-authenticated-user-id',user.id);headers.set('oai-authenticated-user-email',user.email);headers.set('oai-authenticated-user-full-name',encodeURIComponent(user.name));headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');}
      const response=await runtime.fetch(new Request(request,{headers}),{...env,PRIVATE_SCHEDULER_ENABLED:env.SCHEDULER_ENABLED === 'true' ? 'true' : 'false'},ctx);
      if(url.pathname === '/api/me' && response.ok) {
        const data=await response.json();data.authentication='cloudflare-access';return secure(Response.json(data,{headers:{'Cache-Control':'no-store','Vary':'Cookie'}}));
      }
      return secure(response);
    },
    async scheduled(controller,env,ctx) {
      if(env.SCHEDULER_ENABLED !== 'true') return;
      // ScheduledEvent is platform authenticated; no public HTTP scheduler endpoint.
      const task=(async()=>{
        const executionEnv={...env,PRIVATE_SCHEDULER_ENABLED:'true'};
        await dispatchSchedules(executionEnv,async(db,user,id,body,key)=>({...await enqueueWorkflow(executionEnv,user,id,body,key),status:'queued'}));
        await drainQueue(executionEnv,executeNode);await cleanupHistory(executionEnv);
      })();
      ctx.waitUntil(task);
    }
  };
}
export default createStandalone();
