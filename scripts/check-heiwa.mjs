import {fromDisk} from '../worker/heiwa.mjs';
import {resolve} from 'node:path';

// Do not print headers, credential values, signed links or response bodies.
let step='configuration';
try{
  const dir=resolve(process.argv[2]||'.zap-data');
  const partner=fromDisk(dir);
  step='catalogue des films';
  const movies=await partner.catalogue({type:'film'});
  if(!movies.items.length)throw Error();
  step='recherche de Blue Lock';
  const results=await partner.catalogue({type:'anime',q:'Blue Lock'});
  const title=results.items.find(t=>t.title.toLowerCase().replace(/[^a-z]/g,'')==='bluelock');
  if(!title)throw Error();
  step='liste des épisodes de Blue Lock';
  const episodes=await partner.episodes(title.id);
  console.log(episodes.items.length,'épisodes signalés par le partenaire');
  const first=episodes.items.find(e=>e.season===1&&e.episode===1);
  if(!first)throw Error();
  for(const lang of ['VF','VOSTFR']){
    step='Blue Lock S1 E1 · '+lang;
    if(!first.languages.includes(lang)){console.warn(step,'indisponible');process.exitCode=1;continue}
    await partner.player({id:title.id,type:'anime',lang,season:1,episode:1});
    console.log(step,'· adresse du lecteur validée');
  }
  console.log('La lecture réelle reste à vérifier sur le domaine déclaré.');
}catch{
  console.error('Contrôle interrompu pendant la vérification de l’étape « '+step+' ».');
  process.exitCode=1;
}
