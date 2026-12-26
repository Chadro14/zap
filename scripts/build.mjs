import {mkdir,copyFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const output=new URL('public/',root);
await rm(output,{recursive:true,force:true});
await mkdir(output);
for(const name of ['index.html','style.css','lecteur.js','omega.js','xelbox.js','xelbox.svg','tmdb.svg','cinema.svg']){
  if(name.endsWith('.js'))execFileSync(process.execPath,['--check',name],{cwd:root});
  await copyFile(new URL(name,root),new URL(name,output));
}
console.log('xelbox · 8 fichiers publics');
