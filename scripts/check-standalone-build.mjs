import assert from 'node:assert/strict';
import { readFile, stat, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=resolve(import.meta.dirname,'..'),base=resolve(root,'standalone/public');
for(const path of ['.openai','server','scripts','.local']) await assert.rejects(()=>stat(resolve(base,path)));
const routes=JSON.parse(await readFile(resolve(root,'route-manifest.json'),'utf8'));
for(const route of routes){const html=await readFile(resolve(base,'.'+route,'index.html'),'utf8');assert.ok(html.includes('| Taskento</title>'));assert.ok(html.includes('https://taskento.com/'));assert.ok(html.includes('favicon-32.png'));}
for(const file of ['app.js','backend-client.js']){const source=await readFile(resolve(base,file),'utf8');assert.ok(!/ChatGPT|signin-with-chatgpt|signout-with-chatgpt/.test(source),file);}
assert.ok((await readFile(resolve(base,'app.js'),'utf8')).includes('/auth/login'));
const icons=await readdir(resolve(base,'assets/brand'));assert.ok(icons.includes('favicon-32.png'));
console.log(`Standalone build verified: ${routes.length} branded/canonical routes; independent login; no Sites/local runtime files.`);
