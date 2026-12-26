// Explicit network check. Only catalogue requests, no embedded players or video downloads.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createOmega} from '../worker/omega.mjs';

let calls=0;
const api=createOmega({request:(url,opts)=>{calls++;return fetch(url,opts)}});
async function find(kind,query,id){
  const {items}=await api.search(kind,query);
  const match=items.find(x=>x.id===id);
  assert.ok(match,query+' absent des résultats');
  return api.detail(kind,match.id);
}

const trending=await api.search('movie');
assert.ok(trending.items.length,'Tendances cinéma vides');
const movie=await find('movie','Dune','438631');
assert.equal(movie.year,2021);
assert.ok(movie.minutes>0);
console.log(movie.title,movie.year,'·',movie.minutes,'min');

const tv=await find('tv','Stranger Things','66732');
assert.ok(tv.seasons.length>=5&&tv.seasons.every(s=>s.count>0));
console.log(tv.title,'·',tv.seasons.length,'saisons',tv.seasons.map(s=>s.count));

const anime=await api.search('anime');
assert.ok(anime.suggestions.length,'Classement vide');
const blue=await find('anime','Blue Lock','G4PH0WEKE');
for(const label of ['Saison 1','Film · Episode Nagi','Saison 2']){
  const season=blue.seasons.find(s=>s.label===label);
  assert.ok(season,'Section absente · '+label);
  const {items}=await api.episodes(season.id);
  assert.ok(items.length,'Section vide · '+label);
  if(season.count)assert.equal(items.length,season.count,label);
  console.log(blue.title,'·',label,'·',items.length,'dont',items.filter(x=>x.premium).length,'Premium');
}
if(process.argv[2]){
  const {zapRecords}=await import(pathToFileURL(resolve(process.argv[2],'src/zap-catalogue.mjs')));
  const byId=new Map(zapRecords().map(x=>[x.id,x.entry]));
  const film=await find('movie','Felix in Hollywood','128754');
  const id=await api.edition(film,byId);
  assert.equal(id,'102');
  console.log(film.title,'· ZAP',id);
}
console.log(calls,'appels OmegaTech validés. Ce test vérifie le catalogue uniquement.');
