import { readFile, writeFile, rename } from 'node:fs/promises';
import { normalizeManifest } from '../worker/manifest.mjs';
const path=process.argv[2];
if(!path || process.argv.length!==3){console.error('Usage : npm run sync-manifest -- /chemin/vers/catalogue-manifest.json');process.exitCode=2;}
else {
  const target=new URL('../catalogue-manifest.json',import.meta.url);
  const old=normalizeManifest(JSON.parse(await readFile(target,'utf8')));
  const next=normalizeManifest(JSON.parse(await readFile(path,'utf8')));
  const ids=new Set(next.items.map(w=>w.id));
  if(old.items.some(w=>!ids.has(w.id)))throw Error('Export incomplet : des numéros Sayuri sont absents. Copie précédente conservée.');
  const tmp=new URL('../.catalogue-manifest.pending.json',import.meta.url);
  await writeFile(tmp,JSON.stringify(next,null,2)+'\n');
  await rename(tmp,target);
  console.log(next.items.length+' références de métadonnées synchronisées');
}
