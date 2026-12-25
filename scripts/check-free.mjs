import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const list=JSON.parse(readFileSync(new URL('../free.json',import.meta.url)));
const queue=list.flatMap(row=>row.videos.map(v=>({...v,key:row.key})));
let ok=0;
async function check(){
  while(queue.length){
    const {channel,id,key}=queue.shift();
    try{
      const url=new URL('https://www.youtube.com/oembed');
      url.searchParams.set('url','https://www.youtube.com/watch?v='+id);
      url.searchParams.set('format','json');
      const r=await fetch(url,{signal:AbortSignal.timeout(16000)});
      if(r.status===429)queue.length=0;
      if(!r.ok)throw Error('HTTP '+r.status);
      const result=await r.json();
      if(result.type!=='video'||result.author_name!==channel||!result.html?.includes('/embed/'+id))throw Error('Vérifier la chaîne et le lecteur');
      ++ok;
    }catch(e){process.exitCode=1;console.warn(key,id,e.message)}
    await delay(250);
  }
}
await Promise.all([check(),check(),check()]);
console.log(ok,'lecteurs reconnus par YouTube. La disponibilité locale reste à vérifier.');
