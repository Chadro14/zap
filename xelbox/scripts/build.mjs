import {pathToFileURL} from 'node:url';
import {allowFrames} from '../worker/frembed-public.mjs';
import {mkdir,copyFile,rm,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const output=new URL('public/',root);
export async function build({local=false}={}){
  const allowEmbedded=local?process.env.XELBOX_FREMBED!=='0':allowFrames(process.env);
  await rm(output,{recursive:true,force:true});
  await mkdir(output);
  for(const name of ['index.html','style.css','lecteur.js','omega.js','xelbox.js','xelbox.svg','tmdb.svg','cinema.svg']){
    if(name.endsWith('.js'))execFileSync(process.execPath,['--check',name],{cwd:root});
    if(name==='index.html'&&allowEmbedded){
      const html=await readFile(new URL(name,root),'utf8');
      await writeFile(new URL(name,output),html.replace(`<meta http-equiv="Content-Security-Policy" content="frame-src 'none'">`,''));
    }else await copyFile(new URL(name,root),new URL(name,output));
  }
  console.log('xelbox · 8 fichiers publics');
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await build();
