import test from 'node:test';
import assert from 'node:assert/strict';
import {createOmega} from '../worker/omega.mjs';

const ok=data=>Response.json({statusCode:200,success:true,data});
const film={id:12,type:'movie',title:'Essai',year:'2026',poster:'https://other.test/no.jpg',rating:6};
const show={id:25,type:'tv',title:'Série témoin',year:'2020'};
test('Omega · filter mixed results, retain only metadata and coalesce duplicate calls',async()=>{
  let count=0,time=0;
  const api=createOmega({now:()=>time,request:async(url,opts)=>{
    count++;
    assert.equal(url.origin,'https://api.omegatech.app');
    assert.equal(url.pathname,'/api/movie/TMDB');
    assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
    assert.equal(url.searchParams.get('query'),'Essai & 2');
    return ok({results:[film,show,film,{id:0,title:'Unknown'}],embed_urls:['https://other.test']});
  }});
  const search=()=>api.search('movie','Essai & 2');
  const [a,b]=await Promise.all([search(),search()]);
  assert.deepEqual(a,b);assert.equal(count,1);
  assert.deepEqual(a.items,[{id:'12',kind:'movie',title:'Essai',year:2026,poster:''}]);
  await search();assert.equal(count,1);
  time=360000;await search();assert.equal(count,2);
  assert.deepEqual((await api.search('tv','Essai & 2')).items.map(x=>x.id),['25']);
});
test('Omega · reject bad inputs, service failures, malformed data and throttling',async()=>{
  let count=0;
  const api=createOmega({request:async()=>{count++;return new Response('limit',{status:429})}});
  await assert.rejects(api.search('bad'),{status:400});
  await assert.rejects(api.search('movie','x'.repeat(97)),{status:400});
  await assert.rejects(api.detail('tv','../test'),{status:400});
  await assert.rejects(api.episodes('https://other.test'),{status:400});
  assert.equal(count,0);
  await assert.rejects(api.search('movie'),{status:429});
  await assert.rejects(api.search('tv'),{status:429});
  assert.equal(count,1);
  for(const res of [new Response('html'),ok({results:null}),Response.json({success:false,statusCode:200})]){
    await assert.rejects(createOmega({request:()=>res}).search('movie'),{status:502});
  }
});
test('Omega · anime season titles, film grouping, access flags and strict response filtering',async()=>{
  const title={crId:'G4PH0WEKE',title:'BLUE LOCK',seasons:[
    {id:'GRX0C49DZ',title:'Season 1',season_number:1,episode_count:24},
    {id:'GS00371934JAJP',title:'BLUE LOCK THE MOVIE -EPISODE NAGI-',season_number:2,episode_count:1},
    {id:'GY5VCD5N4',title:'Season 2',season_number:3,episode_count:14}
  ]};
  const api=createOmega({request:url=>url.searchParams.get('action')==='detail'?ok(title):
    ok({crSeasonId:'GY5VCD5N4',episodes:[{id:'GD9UE9W7K',episode_number:25,title:'Test',is_premium:true,stream_url:'invalid'}]})});
  const info=await api.detail('anime',title.crId);
  assert.deepEqual(info.seasons.map(s=>s.label),['Saison 1','Film · Episode Nagi','Saison 2']);
  assert.deepEqual((await api.episodes('GY5VCD5N4')).items,[{id:'GD9UE9W7K',number:25,title:'Test',minutes:0,premium:true}]);
  await assert.rejects(api.episodes('GRX0C49DZ'),{status:502});
});

test('Two remote pages stay distinct and never claim a global total',async()=>{
  const api=createOmega({request:url=>ok({total:1,results:[{...film,id:Number(url.searchParams.get('page'))},show]})});
  assert.equal((await api.search('movie','Test',1)).items[0].id,'1');
  assert.equal((await api.search('movie','Test',2)).items[0].id,'2');
  for(const n of [0,-1,101,1.5])await assert.rejects(api.search('movie','Test',n),{status:400});
});
test('MyAnimeList enriches exact matches, no external streams or poster URLs outside the allowlist',async()=>{
  const a={title:'Blue Lock addread more.',url:'https://myanimelist.net/anime/49596/Blue_Lock',
    cover:'https://cdn.myanimelist.net/r/50x70/images/anime/1258/126929.jpg?s=discard',episodes:'24',streams:['https://fake.test/test']};
  const api=createOmega({request:url=>url.pathname.endsWith('/animelist')?
    ok([a,{...a,url:'https://myanimelist.net/anime/50/Other',title:'Other add',cover:'https://fake.test/p.jpg'}]):
    ok({results:[{type:'series',title:'BLUE LOCK',crId:'G4PH0WEKE'}]})});
  const data=await api.search('anime','Blue Lock');
  assert.equal(data.items.length,2);
  assert.equal(data.items[0].id,'G4PH0WEKE');
  assert.equal(data.items[0].malId,'mal-49596');
  assert.equal(data.items[0].poster,'https://cdn.myanimelist.net/images/anime/1258/126929.jpg');
  assert.equal(data.items[1].poster,'');
  assert.doesNotMatch(JSON.stringify(data),/streams|fake.test|discard/);
});
test('An anime search survives loss of one metadata service',async()=>{
  const api=createOmega({request:url=>url.pathname.endsWith('/animelist')?new Response('',{status:500}):
    ok({results:[{type:'series',title:'BLUE LOCK',crId:'G4PH0WEKE'}]})});
  const data=await api.search('anime','Blue Lock');
  assert.ok(data.partial);assert.equal(data.items.length,1);
});
test('Optional TMDB localization is scoped to one host, omits the credential and falls back on errors',async()=>{
  const {localize}=await import('../worker/tmdb.mjs');
  const base={id:'12',kind:'movie',title:'Movie'};
  const result=await localize(base,'fixture',async(url,opts)=>{
    assert.equal(url,'https://api.themoviedb.org/3/movie/12?language=fr-FR');
    assert.equal(opts.redirect,'error');
    return Response.json({id:12,title:'Film',overview:'Résumé',embed_url:'fixture'});
  });
  assert.equal(result.overview,'Résumé');assert.doesNotMatch(JSON.stringify(result),/fixture/);
  assert.deepEqual(await localize(base,'fixture',()=>{throw Error()}),base);
});
