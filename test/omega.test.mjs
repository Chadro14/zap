import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {createOmega,freeEdition} from '../worker/omega.mjs';
import {createZap} from '../worker/index.mjs';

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
test('Omega · anime season titles, film grouping, access flags and existing ZAP references',async()=>{
  const title={crId:'G4PH0WEKE',title:'BLUE LOCK',seasons:[
    {id:'GRX0C49DZ',title:'Season 1',season_number:1,episode_count:24},
    {id:'GS00371934JAJP',title:'BLUE LOCK THE MOVIE -EPISODE NAGI-',season_number:2,episode_count:1},
    {id:'GY5VCD5N4',title:'Season 2',season_number:3,episode_count:14}
  ]};
  const api=createOmega({request:url=>url.searchParams.get('action')==='detail'?ok(title):
    ok({crSeasonId:'GY5VCD5N4',episodes:[{id:'GD9UE9W7K',episode_number:25,title:'Test',is_premium:true,stream_url:'invalid'}]})});
  const info=await api.detail('anime',title.crId);
  assert.deepEqual(info.seasons.map(s=>s.label),['Saison 1','Film · Episode Nagi','Saison 2']);
  const list=[{key:'blue-lock',title:'Blue Lock',type:'anime',videos:['VF','VOSTFR'].map(l=>({season:1,ep:1,languages:[l]}))}];
  assert.deepEqual(freeEdition(info,list),{slug:'blue-lock',count:1,languages:['VF','VOSTFR']});
  assert.equal(freeEdition(info,[...list,...list]),null);
  assert.deepEqual((await api.episodes('GY5VCD5N4')).items,[{id:'GD9UE9W7K',number:25,title:'Test',minutes:0,premium:true}]);
  await assert.rejects(api.episodes('GRX0C49DZ'),{status:502});
});
test('Omega · only match an approved archive file and leave final verification to Sayuri',async()=>{
  const data={id:'example',sources:[{file:'example.mp4',size_bytes:42,url:'https://archive.org/download/example/example.mp4'}]};
  const mock=()=>createOmega({request:()=>Response.json({...data,success:true,statusCode:200})});
  const info={kind:'movie',title:'Test',year:1923};
  const map=new Map([['102',{...info,archive:{id:'example',name:'example.mp4',size:42}}]]);
  assert.equal(await mock().edition(info,map),'102');
  assert.equal(await mock().edition({...info,year:2024},map),null);
  data.sources[0].size_bytes=40;assert.equal(await mock().edition(info,map),null);
  data.sources[0].size_bytes=42;data.sources[0].url='https://other.test/example.mp4';
  assert.equal(await mock().edition(info,map),null);
});
test('Omega · private access control before and after the upstream request',async t=>{
  let count=0;
  const omega=createOmega({request:()=>{count++;access.sync([]);return ok({results:[film]})}});
  const {server,access}=createZap({origin:'https://zap.test',database:':memory:',omega,load:async()=>({zapRecords:()=>[]})});
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>server.close());
  const get=(cookie='')=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:server.address().port,path:'/api/omega/search?kind=movie&q=hello',headers:{Host:'zap.test',Cookie:cookie}},res=>{
      res.resume();res.on('end',()=>resolve(res.statusCode));
    });req.on('error',reject);req.end();
  });
  assert.equal(await get(),401);assert.equal(count,0);
  access.sync(['local']);
  const cookie='__Host-zap='+access.exchange({token:access.issue('local')}).secret;
  assert.equal(await get(cookie),401);assert.equal(count,1);
});
