import { readdir, readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root=resolve(import.meta.dirname,'..'),destination=resolve(root,'standalone/public');
if(destination !== resolve(root,'standalone','public')) throw Error('Unexpected build destination');
await rm(destination,{recursive:true,force:true});await mkdir(destination,{recursive:true});
function independent(text){return text.replaceAll('/signin-with-chatgpt','/auth/login').replaceAll('/signout-with-chatgpt','/auth/logout').replaceAll('Continue with ChatGPT','Continue securely').replaceAll('ChatGPT account','Taskento sign-in').replaceAll('Sign in with ChatGPT','Sign in to Taskento').replaceAll('ChatGPT identity account','hosting identity account').replaceAll('managed by ChatGPT','managed by your hosting identity provider').replaceAll('managed by the platform','managed by your hosting identity provider').replaceAll('ChatGPT manages','Your hosting identity provider manages').replaceAll('finalize the public name, company','finalize company');}
async function copy(dir='') {
  for(const e of await readdir(resolve(root,'dist',dir),{withFileTypes:true})) {
    if(e.name === 'server' || e.name.startsWith('.')) continue;
    const path=dir?dir+'/'+e.name:e.name,target=resolve(destination,path);
    if(e.isDirectory()){await mkdir(target,{recursive:true});await copy(path);continue;}
    if(['.html','.js','.json','.txt'].includes(extname(path))) {
      let text=independent(await readFile(resolve(root,'dist',path),'utf8'));
      if(extname(path)==='.html')text=text.replace('</head>','<link rel="canonical" href="https://taskento.com/'+(path==='index.html'?'':path.replace(/index\.html$/,''))+'"></head>');
      await writeFile(target,text);
    }else await copyFile(resolve(root,'dist',path),target);
  }
}
await copy();
console.log('Built standalone/public: no Sites manifest, embedded Worker or development identity simulator.');
