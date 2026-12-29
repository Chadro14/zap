// Optional network check with the free catalogue and HTML headers only.
import assert from 'node:assert/strict';
import {createFrembed} from '../worker/frembed.mjs';
const api=createFrembed();
for(const [kind,format] of [['movie'],['tv'],['anime','tv'],['anime','movie']]){
  const media=format??kind;
  const page=await api.catalogue(kind,{page:1,format});
  // Anime series on a summary page have no playable episode until opened.
  const row=page.items.find(item=>item.hasPlayer||item.episodes.some(e=>e.hasPlayer)||
    (kind==='anime'&&media==='tv'&&item.episodes.length===0));
  assert.ok(row,'Aucune fiche exploitable sur cette page');
  const [detail]=(await api.catalogue(kind,{id:row.id,format})).items;
  assert.equal(detail?.id,row.id);
  assert.equal(detail.kind,media);
  const ep=detail.episodes.find(item=>item.hasPlayer);
  const target=media==='movie'?detail:ep;
  assert.ok(target?.hasPlayer,'Aucun lecteur correspondant à la fiche');
  const version=target.languages.find(v=>v==='VF'||v==='VOSTFR');
  const {path}=await api.player(kind,row.id,ep?String(ep.season):null,ep?String(ep.episode):null,version,format);
  const response=await fetch(new URL(path,'https://frembed.blog'),{
    method:'HEAD',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)
  });
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type')||'',/^text\/html\b/i);
  console.log([kind,format].filter(Boolean).join('/'),page.items.length,'fiches · correspondance TMDB vérifiée · document HTML accessible');
}
console.log('Ce contrôle ne mesure pas la lecture audio ou vidéo.');
