import {createOmega} from '../worker/omega.mjs';
import {createLibrary} from '../worker/editions.mjs';
import assert from 'node:assert/strict';
const api=createOmega();
for(const kind of ['movie','tv','anime']){
  const v=await api.search(kind);
  console.log('Tendances',kind,(v.items||v.charts).length);
}
const movies=await api.search('movie','Love',1);
const more=await api.search('movie','Love',2);
assert.ok(movies.items.length&&more.items.some(m=>!movies.items.some(a=>a.id===m.id)));
console.log('Films Love, pages 1 et 2',movies.items.length,more.items.length);
const series=await api.search('tv','Love',1);
assert.ok(series.items.length&&series.items.every(s=>s.kind==='tv'));
console.log('Séries Love',series.items.length);
const search=await api.search('anime','Blue Lock');
console.log('Animes dont MyAnimeList',search.items.length,search.items.filter(x=>x.malId||x.id.startsWith('mal-')).length);
const blue=search.items.find(x=>x.id==='G4PH0WEKE');
assert.ok(blue);
const details=await api.detail('anime',blue.id);
for(const s of details.seasons){
  const {items}=await api.episodes(s.id);
  console.log(s.label,items.length,items.filter(x=>x.premium).length,'premium');
}
const verified=await createLibrary().list();
console.log('Éditions vérifiées en RDC',verified.length);
