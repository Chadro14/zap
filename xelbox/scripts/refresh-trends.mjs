import {writeFile} from 'node:fs/promises';
import {createOmega} from '../worker/omega.mjs';
const api=createOmega(), snapshot={};
for(const kind of ['movie','tv','anime']){
  const response=await api.search(kind);
  const rows=response.items??response.charts;
  if(!rows?.length||rows.some(x=>x.kind!==kind))throw Error('Empty or invalid chart');
  snapshot[kind]=rows;
  console.log(kind,rows.length);
}
await writeFile(new URL('../trends.json',import.meta.url),JSON.stringify(snapshot,null,2)+'\n');
