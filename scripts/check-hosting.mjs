import { readFile } from 'node:fs/promises';
const file=process.argv[2]||'wrangler.jsonc';
let config;try{config=JSON.parse(await readFile(file,'utf8'));}catch{throw Error('Copy wrangler.example.jsonc to wrangler.jsonc and fill your deployment values (JSON without comments).');}
const vars=config.vars||{},db=config.d1_databases?.find(d=>d.binding==='DB');
if(config.main!=='worker/standalone.mjs'||config.workers_dev!==false||config.preview_urls!==false||config.assets?.run_worker_first!==true)throw Error('Use the standalone entry point with Worker-first assets and alternate ingress disabled.');
if(!db || !/^[a-f0-9-]{36}$/.test(db.database_id)||db.database_id==='00000000-0000-0000-0000-000000000000')throw Error('Configure your own real D1 database UUID.');
if(vars.PUBLIC_ORIGIN!=='https://taskento.com'||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(vars.ACCESS_ISSUER)||!/^[a-f0-9]{64}$/.test(vars.ACCESS_AUD))throw Error('Configure taskento.com and your actual Cloudflare Access team issuer/application AUD.');
if(vars.PRIVATE_SCHEDULER_ENABLED!=='false')throw Error('The public HTTP scheduler must remain disabled.');
if(!config.routes?.some(r=>r.pattern==='taskento.com'&&r.custom_domain===true))throw Error('taskento.com Custom Domain is required.');
for(const key of Object.keys(vars))if(/SECRET|TOKEN|VAULT_KEY_V\d/.test(key))throw Error('Secrets belong in Wrangler secret storage.');
console.log('Hosting configuration valid. Still verify Access policies, runtime secrets, migrations, domain ownership and live journeys before cutover.');
