import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {route} from '../worker/index.mjs';
import {normalizeManifest,loadManifest} from '../worker/manifest.mjs';
import raw from '../catalogue-manifest.json' with {type:'json'};
const bundle=normalizeManifest(raw), origin='https://zap.example.invalid';
const forbiddenNetwork=()=>{throw Error('Aucun appel externe attendu');};
const get=(path,env={},network=forbiddenNetwork,headers={})=>route(new Request(origin+path,{headers}),env,network);
const trusted='test-only-synthetic-manifest-secret-123456789';
test('Les 293 références Sayuri gardent leurs numéros et ne diffusent aucun média',async()=>{
  const r=await get('/api/catalogue'), data=await r.json();
  assert.equal(r.status,200);assert.equal(data.mode,'bundle');assert.equal(data.version,1);
  assert.equal(data.count,293);assert.deepEqual(data.items.map(x=>x.id),Array.from({length:293},(_,i)=>String(i+1).padStart(2,'0')));
  assert.deepEqual(data.items,bundle.items);
  assert.ok(data.items.every(item=>item.rightsStatus==='unverified'));
  assert.equal(data.items.filter(item=>item.kind==='film').length,207);
  assert.equal(data.items.filter(item=>item.kind==='serie').length,17);
  assert.equal(data.items.filter(item=>item.kind==='anime').length,69);
  const stats=await(await get('/api/stats')).json();
  assert.equal(stats.references,293);assert.equal(stats.mediaPlayable,0);assert.equal(stats.verifiedPlaybackCD,0);
  assert.equal(stats.rightsAuthorizedDeclared,0);
});
test('Recherche par numéro, filtres, fiche individuelle et refus des paramètres inattendus',async()=>{
  assert.equal((await(await get('/api/catalogue?q=1')).json()).items.some(x=>x.id==='01'),true);
  assert.equal((await(await get('/api/catalogue?q=N%C2%B0%20293')).json()).items.some(x=>x.id==='293'),true);
  assert.equal((await(await get('/api/catalogue?kind=anime')).json()).count,69);
  assert.equal((await(await get('/api/catalogue?rights=authorized')).json()).count,0);
  assert.equal((await(await get('/api/titres/01')).json()).id,'01');
  for(const p of ['/api/catalogue?source=old','/api/catalogue?kind=foo','/api/catalogue?kind=film&kind=film','/api/catalogue?q='+'a'.repeat(101)])assert.equal((await get(p)).status,400);
  assert.equal((await get('/api/titres/999')).status,404);
});
test('Manifeste : champs non déclarés supprimés, doublons/numéros invalide rejetés',()=>{
  const fixture={version:1,items:[{id:'01',title:'Exemple',kind:'film',rightsStatus:'unverified',url:'https://example.invalid/private',key:'never-copy',durationSeconds:42},{id:'02',title:'Autre',kind:'serie',rightsStatus:'authorized',poster:'https://example.invalid/unsafe.jpg'}]};
  const normalized=normalizeManifest(fixture);
  assert.deepEqual(normalized.items[0],{id:'01',title:'Exemple',kind:'film',rightsStatus:'unverified',durationSeconds:42});
  assert.ok(!Object.hasOwn(normalized.items[1],'poster'));
  for(const item of [{...fixture.items[0],id:'001'},{...fixture.items[0],id:'00'},{...fixture.items[0],id:'x01'},{...fixture.items[0],rightsStatus:'maybe'}]){
    assert.throws(()=>normalizeManifest({...fixture,items:[fixture.items[0],item]}));
  }
});
test('Synchronisation distante authentifiée, nouvelle référence conservée, pas de fuite de données',async()=>{
  const env={SAYURI_MANIFEST_URL:'https://sayuri.example.invalid/catalogue',SAYURI_MANIFEST_TOKEN:trusted};
  let calls=0;
  const item={id:'294',title:'Titre synthétique',kind:'film',rightsStatus:'authorized',src:'https://example.invalid/forbidden',token:'never-copy'};
  const response=await get('/api/catalogue',env,async(url,init)=>{
    assert.equal(url,env.SAYURI_MANIFEST_URL);assert.equal(init.headers.Authorization,'Bearer '+trusted);assert.equal(init.redirect,'error');calls++;
    return Response.json({version:1,items:[...bundle.items,item]});
  });
  const text=await response.text(), data=JSON.parse(text);
  assert.equal(data.mode,'remote');assert.equal(data.count,294);assert.equal(data.items.at(-1).id,'294');
  assert.ok(!text.includes('never-copy')&&!text.includes('forbidden')&&!text.includes(trusted));
  assert.equal((await get('/api/stats',env,()=>{throw Error('cache perdu')})).status,200);assert.equal(calls,1);
});
test('Une panne, un manifeste incomplet ou une URL invalide conserve la copie et retire les droits déclarés',async()=>{
  const one=normalizeManifest({version:1,items:[{id:'01',title:'Exemple',kind:'film',rightsStatus:'authorized'}]});
  for(const [i,network] of [()=>{throw Error('private')},()=>Response.json({version:1,items:[]}),()=>new Response('x'.repeat(2097153),{headers:{'Content-Type':'application/json'}}),()=>new Response('stream',{headers:{'Content-Type':'video/mp4'}}),()=>Response.redirect('https://example.invalid')].entries()){
    const env={SAYURI_MANIFEST_URL:'https://sayuri.example.invalid/fail-'+i,SAYURI_MANIFEST_TOKEN:trusted};
    const result=await loadManifest(one,env,network);
    assert.equal(result.mode,'bundle-stale');assert.equal(result.items.length,1);assert.equal(result.items[0].rightsStatus,'unverified');
  }
  const invalid=await loadManifest(one,{SAYURI_MANIFEST_URL:'http://localhost/hidden',SAYURI_MANIFEST_TOKEN:trusted},forbiddenNetwork);
  assert.equal(invalid.mode,'bundle-stale');assert.equal(invalid.items[0].rightsStatus,'unverified');
});
test('Ancien catalogue inaccessible ; accès durable absent refuse la connexion',async()=>{
  const env={ASSETS:{fetch:()=>new Response('asset visible')}};
  for(const p of ['/catalogue.js','/catalogue-manifest.json','/lecteur.js','/cloudflare/worker.js','/worker/auth.mjs','/api/stream','/api/titres/01/parties/1'])assert.equal((await get(p,env)).status,404);
  assert.equal((await get('/',env)).status,200);
  assert.equal((await get('/api/titres/01/playback')).status,403);
  assert.equal((await(await get('/api/access/state')).json()).authenticated,false);
  const request=new Request(origin+'/api/auth/request',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal((await route(request,{},forbiddenNetwork)).status,503);
});
test('Même un titre déclaré autorisé exige une session et ne livre jamais de lecteur non configuré',async()=>{
  const dev=randomBytes(32).toString('base64url'),session=randomBytes(32).toString('base64url');
  const env={SAYURI_MANIFEST_URL:'https://sayuri.example.invalid/access-case',SAYURI_MANIFEST_TOKEN:trusted,
    ZAP_SAYURI_SECRET:'synthetic-test-only-auth-key-9876543210987654321',
    ZAP_AUTH:{idFromName:x=>x,get:()=>({fetch:async req=>{
      assert.equal(new URL(req.url).pathname,'/verify');
      return Response.json({authorized:true});
    }})}};
  const net=async()=>Response.json({version:1,items:bundle.items.map(w=>w.id==='01'?{...w,rightsStatus:'authorized',src:'https://example.invalid/not-public'}:w)});
  assert.equal((await get('/api/titres/01/playback',env,net)).status,401);
  const headers={Cookie:'__Host-zap_device='+dev+'; __Host-zap_session='+session};
  assert.equal((await get('/api/titres/01/playback',env,net,headers)).status,503);
  assert.equal((await get('/api/titres/02/playback',env,net,headers)).status,403);
  assert.equal((await(await get('/api/access/state',env,net,headers)).json()).authenticated,true);
  const item=await(await get('/api/titres/01',env,net)).json();
  assert.ok(!Object.hasOwn(item,'src'));
});
test('Édition autonome cohérente : actifs actuels, pas de médias, aucun ancien catalogue',async()=>{
  const {default:worker,ZapAuth}=await import('../cloudflare/worker.js');
  assert.equal(typeof ZapAuth,'function');
  const call=async path=>worker.fetch(new Request(origin+path),{});
  for(const file of ['index.html','style.css','zap.js','navigation.js']){
    const result=await call(file==='index.html'?'/':'/'+file);
    assert.equal(result.status,200);assert.equal(await result.text(),await readFile(new URL('../'+file,import.meta.url),'utf8'));
  }
  assert.equal((await call('/catalogue.js')).status,404);
  assert.equal((await call('/catalogue-manifest.json')).status,404);
  assert.equal((await call('/film.mp4')).status,404);
  assert.deepEqual((await(await call('/api/catalogue')).json()).items,bundle.items);
  assert.equal((await call('/api/titres/01/playback')).status,403);
});
