import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const dir=new URL('dist/zap/',root);
await rm(dir,{recursive:true,force:true});
await mkdir(new URL('worker/',dir),{recursive:true});
for (const name of ['index.html','omega.js','trends.json','worker/omega.mjs','tmdb.svg','style.css','cinema.svg','lecteur.js','zap.js','worker/index.mjs','worker/access.mjs','worker/providers.mjs']){
  await writeFile(new URL(name,dir),await readFile(new URL(name,root)));
}
