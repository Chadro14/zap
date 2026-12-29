import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createFrembed,privatePreview} from '../worker/frembed.mjs';
import {createXelbox} from '../worker/index.mjs';
import {memory} from './memory.mjs';

const origin='https://frembed.blog';
const film={title:'  Exemple  ',tmdb:'123',year:'2026',version:'TrueFrench',
  poster:'https://image.tmdb.org/t/p/w780/test.jpg',link:origin+'/embed/movie/123',
  url:'https://unknown.test',streams:['hidden'],credit:'invented',evidence:'invented'};
const episode=(sa,epi,version='VF')=>({...film,sa,epi,version,link:origin+'/embed/serie/123?sa='+sa+'&epi='+epi});
const ok=(items,extra={})=>Response.json({status:200,result:{page:1,totalPages:4,items,...extra}});
const make=request=>createFrembed({request});
const invalid={status:400,code:'selection'};

test('Frembed · enabled only in a specifically selected Vercel preview',()=>{
  for(const env of [{},{VERCEL_ENV:'preview'},{VERCEL_ENV:'production',XELBOX_FREMBED:'1'},
    {VERCEL_ENV:'development',XELBOX_FREMBED:'1'}])assert.equal(privatePreview(env),false);
  assert.ok(privatePreview({VERCEL_ENV:'preview',XELBOX_FREMBED:'1'}));
});
test('Frembed · exact public endpoint, no credentials, no arbitrary fields, no invented language',async()=>{
  let args;
  const api=make((url,opts)=>{
    args=[url,opts];
    return ok([film,film,{...film,tmdb:456,poster:'https://image.tmdb.org.other.test/hi',version:null},
      {...film,tmdb:null},{...film,tmdb:'45/2'},{...film,title:null}]);
  });
  const result=await api.catalogue('movie',{page:1});
  assert.equal(args[0].href,origin+'/api/public/v1/movies?order=latest&limit=12&page=1');
  assert.equal(args[1].redirect,'error');assert.equal(args[1].credentials,'omit');
  assert.deepEqual(args[1].headers,{accept:'application/json'});
  assert.deepEqual(result,{more:true,items:[
    {kind:'movie',title:'Exemple',id:'123',year:2026,poster:film.poster,languages:['VF'],hasPlayer:true,episodes:[]},
    {kind:'movie',title:'Exemple',id:'456',year:2026,poster:'',languages:[],hasPlayer:false,episodes:[]}
  ]});
});
test('Frembed · group episodes by series, season and number and retain all known languages',async()=>{
  const api=make(()=>ok([episode(2,10),episode(1,3),episode(1,3,'VostFR'),episode(1,3),
    episode(0,1,null),episode(1,0),episode(1,-1),episode('x',1),episode(1,4,'TT')]));
  const [entry]=(await api.catalogue('tv',{page:1})).items;
  assert.deepEqual(entry.episodes.map(e=>[e.season,e.episode,e.languages]),[
    [0,1,[]],[1,3,['VF','VOSTFR']],[1,4,[]],[2,10,['VF']]
  ]);
  assert.equal((await api.player('tv','123','1','3')).path,'/embed/serie/123?sa=1&epi=3');
  await assert.rejects(api.player('tv','123','2','3'),{status:404});
});
test('Frembed · never use a returned cross-origin, extra-parameter, wrong-title or wrong-episode URL',async()=>{
  for(const link of [undefined,'https://other.test/embed/movie/123',film.link+'?go=/test',film.link+'4',
    origin+'/embed/serie/123?sa=1&epi=1','javascript:void(0)']){
    const api=make(()=>ok([{...film,link}]));
    await assert.rejects(api.player('movie','123',null,null),{status:404});
  }
  const wrong=make(()=>ok([{...episode(1,1),link:episode(1,2).link}]));
  await assert.rejects(wrong.player('tv','123','1','1'),{status:404});
  const mismatch=make(()=>ok([film]));
  await assert.rejects(mismatch.player('movie','124',null,null),{status:502});
  assert.deepEqual(await mismatch.player('movie','123',null,null),{path:'/embed/movie/123'});
});
test('Frembed · validate IDs and page bounds before contacting provider',async()=>{
  let count=0;
  const api=make(()=>{count++;return ok([])});
  for(const opt of [{page:0},{page:1.2},{page:101},{page:1,id:'1'},{id:'0'},{id:'../5'},{id:'1?redirect'}])
    await assert.rejects(api.catalogue('movie',opt),invalid);
  await assert.rejects(api.catalogue('anime',{page:1}),invalid);
  for(const args of [['movie','123','1','2'],['tv','123',null,'1'],['tv','123','1','0'],['tv','123','1','4?x']])
    await assert.rejects(api.player(...args),invalid);
  assert.equal(count,0);
});
test('Frembed · bad upstream data is not treated as a playable edition',async()=>{
  for(const res of [new Response('bad'),new Response('x',{status:500}),ok([film],{page:2}),ok('bad'),
    Response.json({status:0,result:{items:[film]}}),ok([film],{padding:'x'.repeat(1024*1024)})]){
    await assert.rejects(make(()=>res).catalogue('movie',{page:1}),{status:502,code:'frembed_unavailable'});
  }
  assert.deepEqual(await make(()=>ok([],{totalPages:0})).catalogue('tv',{page:1}),{items:[],more:false});
});
test('Frembed · coalesce concurrent requests, expire cache and pause on quota',async()=>{
  let calls=0,time=0;
  const api=createFrembed({now:()=>time,request:async()=>{
    calls++;
    return calls===2?new Response('',{status:429}):ok([film]);
  }});
  const list=()=>api.catalogue('movie',{page:1});
  await Promise.all([list(),list()]);await list();assert.equal(calls,1);
  time+=301000;
  await assert.rejects(list(),{status:429});
  await assert.rejects(list(),{status:429});assert.equal(calls,2);
  time+=31000;await list();assert.equal(calls,3);
});
function setup(frembed){
  const host='https://private.test',handle=createXelbox({store:memory(),frembed});
  async function call(query,cookie='',data){
    return handle(new Request(host+'/api/xelbox?op='+query,{
      headers:{cookie,origin:host,'content-type':'application/json'},
      ...(data?{method:'POST',body:JSON.stringify(data)}:{})
    }));
  }
  const register=async()=>(await call('register','',{name:'demo',pass:randomBytes(16).toString('hex')}))
    .headers.getSetCookie()[0].split(';')[0];
  return {call,register};
}
test('Xelbox · default off, even with a valid session',async()=>{
  const {call,register}=setup(),cookie=await register();
  assert.equal((await (await call('availability',cookie)).json()).frembed,false);
  assert.equal((await call('frembed&kind=movie&page=1',cookie)).status,404);
  assert.equal((await call('frembedPlayer&kind=movie&id=123',cookie)).status,404);
});
test('Xelbox · session required, current direct playback policy intact, no blind URL relay',async()=>{
  let count=0;
  const {call,register}=setup(make(()=>{count++;return ok([film])}));
  const query='frembed&kind=movie&page=1',open='frembedPlayer&kind=movie&id=123';
  for(const path of [query,open])assert.equal((await call(path)).status,401);
  const cookie=await register();
  for(const path of [query+'&id=123',query+'&kind=tv',query+'&url=test',query+'&op=play',
    'frembed&kind=movie&page=1e1',open+'&id=456',open+'&season=1',open+'&link=hi'])
    assert.equal((await call(path,cookie)).status,400);
  assert.equal(count,0);
  const r=await call(query,cookie);
  assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
  assert.doesNotMatch(await r.text(),/unknown\.test|embed\/movie|streams|evidence|invented/);
  assert.equal((await call('play&kind=movie&id=123',cookie)).status,404);
  assert.deepEqual(await (await call('availability',cookie)).json(),{items:[],frembed:true});
  assert.deepEqual(await (await call(open,cookie)).json(),{path:'/embed/movie/123'});
  await call('logout',cookie,{});
  assert.equal((await call(open,cookie)).status,401);
});
test('Xelbox · revocation while a player is opening prevents the response',async()=>{
  const {call,register}=setup(make(async()=>{await call('logout',cookie,{});return ok([film])}));
  const cookie=await register();
  assert.equal((await call('frembedPlayer&kind=movie&id=123',cookie)).status,401);
});

test('6.5 · anime lists never invent an episode, and formats have separate cache keys',async()=>{
  const calls=[];
  const api=make(url=>{
    calls.push(url.href);
    if(url.pathname.endsWith('/123'))return ok([episode(1,1,'VF_VOSTFR')],{type:'tv'});
    return ok([{...episode(2,1),epi:undefined,type:'tv'}]);
  });
  const [preview]=(await api.catalogue('anime',{page:1,format:'tv'})).items;
  assert.equal(calls[0],origin+'/api/public/v1/anime?type=tv&order=latest&limit=12&page=1');
  assert.equal(preview.kind,'tv');assert.deepEqual(preview.episodes,[]);assert.equal(preview.hasPlayer,false);
  assert.deepEqual(preview.languages,[]);
  const [title]=(await api.catalogue('anime',{id:'123',format:'tv'})).items;
  assert.deepEqual(title.episodes[0].languages,['VF','VOSTFR']);
  assert.deepEqual((await api.catalogue('anime',{id:'123',format:'movie'})).items,[]);
  for(const lang of ['VF','VOSTFR']){
    assert.deepEqual(await api.player('anime','123','1','1',lang,'tv'),{path:'/embed/serie/123?sa=1&epi=1'});
  }
  assert.equal(calls.length,3);
  await assert.rejects(api.player('anime','123','1','2','VF','tv'),{status:404});
  await assert.rejects(api.player('anime','123',null,null,'VF','movie'),{status:404});
});

test('6.5 · anime film object, unavailable title and unsupported source are handled separately',async()=>{
  const api=make(()=>Response.json({status:200,result:{type:'movie',...film,version:'VostFR'}}));
  const [entry]=(await api.catalogue('anime',{format:'movie',id:'123'})).items;
  assert.equal(entry.kind,'movie');assert.deepEqual(entry.languages,['VOSTFR']);
  assert.deepEqual(await api.player('anime','123',null,null,'VOSTFR','movie'),{path:'/embed/movie/123'});
  await assert.rejects(api.player('anime','123',null,null,'VF','movie'),{status:404});
  const empty=make(()=>new Response(null,{status:404}));
  assert.deepEqual((await empty.catalogue('anime',{format:'movie',id:'123'})).items,[]);
  await assert.rejects(empty.catalogue('anime',{format:'movie',page:1}),{status:502});
  await assert.rejects(api.catalogue('anime',{format:'tv',id:'mal-49596'}),invalid);
  await assert.rejects(api.catalogue('anime',{format:'tv',id:'G4PH0WEKE'}),invalid);
  await assert.rejects(api.player('anime','123','1','1','VF','live'),invalid);
});

test('6.5 · no language leaks between episodes or from mismatched links',async()=>{
  const api=make(()=>ok([episode(1,1,'VF'),{...episode(1,1,'Vostfr'),link:'https://other.test'},
    episode(1,2,'VOSTFR'),episode(1,3,null),episode(1,4,'Multi')]));
  const [entry]=(await api.catalogue('tv',{id:'123'})).items;
  assert.deepEqual(entry.episodes.map(x=>x.languages),[['VF'],['VOSTFR'],[],['Multi']]);
  for(const [ep,lang] of [['1','VOSTFR'],['2','VF'],['3','VF'],['4','VOSTFR']]){
    await assert.rejects(api.player('tv','123','1',ep,lang),{status:404});
  }
  assert.equal((await api.player('tv','123','1','2','VOSTFR')).path,'/embed/serie/123?sa=1&epi=2');
});

test('6.5 · private endpoints validate version, format and login at every opening',async()=>{
  const {call,register}=setup(make(()=>ok([episode(1,1,'VOSTFR')],{type:'tv'})));
  const opener='frembedPlayer&kind=anime&format=tv&id=123&season=1&episode=1';
  const pick=opener+'&version=VOSTFR';
  const query='frembed&kind=anime&format=tv&id=123';
  assert.equal((await call(pick)).status,401);
  const cookie=await register();
  for(const req of [pick+'&version=VF',pick+'&host=Uqload',query+'&format=movie',opener+'&version=FAKE',
    query.replace('anime','tv'),query.replace('format=tv&',''),query.replace('id=123','id=../123')]){
    assert.equal((await call(req,cookie)).status,400,req);
  }
  assert.equal((await call(opener+'&version=VF',cookie)).status,404);
  assert.deepEqual(await (await call(pick,cookie)).json(),{path:'/embed/serie/123?sa=1&epi=1'});
  await call('logout',cookie,{});
  assert.equal((await call(pick,cookie)).status,401);
});

for(const [kind,format] of [['movie'],['tv'],['anime','movie'],['anime','tv']]){
  const series=(format??kind)==='tv';
  test('6.5 · authenticated VF and VOSTFR choices stay on the same '+[kind,format].filter(Boolean).join('/'),async()=>{
    const api=make(url=>{
      assert.equal(url.pathname,'/api/public/v1/'+(kind==='movie'?'movies':kind)+'/123');
      if(format==='movie')return Response.json({status:200,result:{...film,version:'VF_VOSTFR',type:'movie'}});
      if(series)return ok([episode(2,3,'VF'),episode(2,3,'VOSTFR'),episode(2,3,'VF')],format?{type:format}:{});
      return ok([film,{...film,version:'VostFR'},film]);
    });
    const {call,register}=setup(api),cookie=await register();
    const query='&kind='+kind+(format?'&format='+format:'')+'&id=123';
    const data=await (await call('frembed'+query,cookie)).json();
    assert.equal(data.items.length,1);
    const [item]=data.items;
    assert.equal(item.episodes.length,series?1:0);
    assert.deepEqual((series?item.episodes[0]:item).languages,['VF','VOSTFR']);
    for(const version of ['VF','VOSTFR']){
      const pick='frembedPlayer'+query+(series?'&season=2&episode=3':'')+'&version='+version;
      assert.deepEqual(await (await call(pick,cookie)).json(),{
        path:series?'/embed/serie/123?sa=2&epi=3':'/embed/movie/123'
      });
      assert.equal((await call(pick+'&version='+version,cookie)).status,400);
    }
  });
}
