import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root=resolve(import.meta.dirname,'..'),dist=resolve(root,'dist'),assets={};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
async function walk(dir=''){for(const e of await readdir(resolve(dist,dir),{withFileTypes:true})){const p=dir?dir+'/'+e.name:e.name;if(['server','.openai'].includes(e.name))continue;if(e.isDirectory())await walk(p);else{const b=await readFile(resolve(dist,p));assets['/'+p]={type:types[extname(p)]||'application/octet-stream',body:b.toString('base64')};}}}
await walk();await mkdir(resolve(dist,'server'),{recursive:true});
const runtime=(await readFile(resolve(root,'worker/runtime.mjs'),'utf8')).replace(/^import .* from '\.\/(?:services|delivery|launch|conditions).mjs';\r?\n/gm,'');
await writeFile(resolve(dist,'server/index.js'),'const STATIC_ASSETS='+JSON.stringify(assets)+';\n'+await readFile(resolve(root,'worker/services.mjs'),'utf8')+'\n'+(await readFile(resolve(root,'worker/delivery.mjs'),'utf8')).replace(/^import .* from '\.\/(?:services|launch|conditions).mjs';\r?\n/gm,'')+'\n'+await readFile(resolve(root,'worker/conditions.mjs'),'utf8')+'\n'+await readFile(resolve(root,'worker/launch.mjs'),'utf8')+'\n'+runtime);
await mkdir(resolve(dist,'.openai'),{recursive:true});await writeFile(resolve(dist,'.openai/hosting.json'),await readFile(resolve(root,'.openai/hosting.json')));
console.log(`Built Worker with ${Object.keys(assets).length} embedded static assets.`);
