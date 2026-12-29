import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createXelbox} from '../worker/index.mjs';
import {createFrembed} from '../worker/frembed.mjs';
import {configureFrembed,allowFrames} from '../worker/frembed-public.mjs';
import {memory} from './memory.mjs';

const production={VERCEL_ENV:'production'};
const example={kind:'tv',id:'721',completePlayer:true,reference:'fixture',countries:['CD'],expires:5000};
const fixture=()=>createFrembed({request:async url=>{
  const movie=url.pathname.includes('/movies/');
  const link='https://frembed.blog/embed/'+(movie?'movie/721':'serie/721?sa=1&epi=3');
  const item={title:'Exemple',tmdb:'721',version:'VF_VOSTFR',link,...(movie?{}:{sa:1,epi:3})};
  return Response.json({status:200,result:{type:movie?'movie':'tv',items:[item]}});
}});
const denied={status:404,code:'unavailable'};

test('6.5.1 · production exposes catalogue only by default, private previews still require explicit opt-in',async()=>{
  for(const env of [{},{VERCEL_ENV:'preview'},{VERCEL_ENV:'development'}, {...production,XELBOX_FREMBED:'0'}]){
    assert.equal(configureFrembed(env),undefined);
    assert.equal(allowFrames(env,[example],1000),false);
  }
  const preview={VERCEL_ENV:'preview',XELBOX_FREMBED:'1'},source=fixture();
  assert.equal(configureFrembed(preview,{source}),source);
  assert.equal(allowFrames(preview),true);
  for(const env of [production,{...production,XELBOX_FREMBED:'1'}]){
    const api=configureFrembed(env,{source,rows:[]});
    assert.equal(allowFrames(env,[]),false);
    const data=await api.catalogue('movie',{id:'721'},'CD');
    assert.deepEqual(data.items[0].languages,['VF','VOSTFR']);
    assert.equal(data.items[0].hasPlayer,false);
    await assert.rejects(api.player('movie','721',null,null,'VF',undefined,'CD'),denied);
  }
});

test('6.5.1 · same cached record cannot leak access across countries, formats or dates',async()=>{
  let time=1000;
  const api=configureFrembed(production,{source:fixture(),rows:[example],now:()=>time});
  assert.equal(allowFrames(production,[example],time),true);
  for(const country of ['CD','FR',null,'CD,FR','CD']){
    const data=await api.catalogue('anime',{id:'721',format:'tv'},country);
    assert.equal(data.items[0].episodes[0].hasPlayer,country==='CD');
    assert.deepEqual(data.items[0].episodes[0].languages,['VF','VOSTFR']);
    assert.doesNotMatch(JSON.stringify(data),/fixture|countries|reference|\/embed\//);
  }
  const open=()=>api.player('anime','721','1','3','VOSTFR','tv','CD');
  assert.equal((await open()).path,'/embed/serie/721?sa=1&epi=3');
  await assert.rejects(api.player('movie','721',null,null,'VF',undefined,'CD'),denied);
  await assert.rejects(api.player('tv','721','1','9','VF',undefined,'CD'),denied);
  await assert.rejects(api.player('tv','721','1','3','VF',undefined,'FR'),denied);
  await assert.rejects(api.player('tv','722','1','3','VF',undefined,'CD'),denied);
  time=5000;
  assert.equal(allowFrames(production,[example],time),false);
  await assert.rejects(open(),denied);
  assert.equal((await api.catalogue('anime',{id:'721',format:'tv'},'CD')).items[0].episodes[0].hasPlayer,false);
});

test('6.5.1 · malformed, partial or expired approvals never open a frame',async()=>{
  for(const change of [{id:'*'},{kind:'anime'},{completePlayer:false},{reference:'  '},{expires:500},
    {countries:['*']},{countries:[]},{countries:['CD','']},{expires:null}]){
    const rows=[{...example,...change}];
    const api=configureFrembed(production,{source:fixture(),rows,now:()=>1000});
    assert.equal(allowFrames(production,rows,1000),false);
    await assert.rejects(api.player('tv','721','1','3','VF',undefined,'CD'),denied);
  }
  let time=100;
  const api=configureFrembed(production,{rows:[example],now:()=>time,source:{async player(){time=5001;return {path:'unused'}}}});
  await assert.rejects(api.player('tv','721','1','3','VF',undefined,'CD'),denied);
});

test('6.5.1 · anonymous and direct player requests are checked server-side',async()=>{
  const store=memory(),origin='https://xelbox.test';
  const build=rows=>createXelbox({store,frembed:configureFrembed(production,{rows,now:()=>1000,source:fixture()})});
  let h=build([]),cookie='';
  const call=(op,body,country='CD')=>h(new Request(origin+'/api/xelbox?op='+op,{
    headers:{origin,cookie,'x-vercel-ip-country':country,'content-type':'application/json'},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})
  }));
  const player='frembedPlayer&kind=tv&id=721&season=1&episode=3&version=VF';
  const query='frembed&kind=tv&id=721';
  assert.equal((await call(query)).status,401);
  assert.equal((await call(player)).status,401);
  const r=await call('register',{name:'tester',pass:randomBytes(18).toString('hex')});
  cookie=r.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await (await call('availability')).json()).frembed,true);
  const [item]=(await (await call(query)).json()).items;
  assert.equal(item.episodes[0].hasPlayer,false);
  assert.equal((await call(player)).status,404);
  assert.equal((await call(player+'&country=CD')).status,400);
  h=build([example]);
  assert.equal((await call(player,null,'FR')).status,404);
  assert.equal((await call(player)).status,200);
  await call('logout',{});
  assert.equal((await call(player)).status,401);
});
