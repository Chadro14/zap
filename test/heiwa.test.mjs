import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {createHeiwa,loadHeiwa} from '../worker/heiwa.mjs';
import {createZap} from '../worker/index.mjs';
import {fakePartner,sample,fakeKey} from './partner-fixture.mjs';

test('no key, untrusted provider or invalid configuration cannot enable the integration',()=>{
  assert.equal(loadHeiwa(':memory:'),null);
  assert.throws(()=>createHeiwa(sample,''));
  for(const url of ['https://heiwastream.fr.other.test','http://heiwastream.fr','https://other.test','https://heiwastream.fr@other.test']){
    assert.throws(()=>createHeiwa({...sample,apiOrigin:url},fakeKey));
    assert.throws(()=>createHeiwa({...sample,frameOrigin:url},fakeKey));
  }
});
test('pages, film/anime and language filters, title search, editions and cache',async()=>{
  let count=0,time=0;
  const p=createHeiwa(sample,fakeKey,{request:(...a)=>{count++;return fakePartner(...a)},now:()=>time});
  const [first,second]=await Promise.all([p.catalogue(),p.catalogue()]);
  assert.deepEqual(first,second);assert.equal(count,1);
  assert.equal(first.more,true);assert.equal(first.items.length,2);
  assert.ok(!JSON.stringify(first).includes(fakeKey));
  time+=121000;await p.catalogue();assert.equal(count,2);
  const last=await p.catalogue({page:2});assert.equal(last.more,false);assert.equal(last.items[0].id,'m44');
  assert.deepEqual((await p.catalogue({type:'film'})).items.map(x=>x.id),['m33']);
  assert.deepEqual((await p.catalogue({q:'blue lock',lang:'VOSTFR'})).items.map(x=>x.id),['a22']);
  assert.deepEqual((await p.episodes('a22')).items,[
    {season:1,episode:1,languages:['VF','VOSTFR']},{season:2,episode:3,languages:['VOSTFR']}
  ]);
  const edition={id:'a22',type:'anime',lang:'VOSTFR',season:2,episode:3};
  const v=await p.player(edition);
  assert.equal(new URL(v.url).searchParams.get('audio'),'VOSTFR');
  assert.ok(!v.url.includes(fakeKey));
  await assert.rejects(p.player({...edition,lang:'VF'}),{status:404});
  await assert.rejects(p.player({...edition,id:'bad/id'}),{status:400});
  await assert.rejects(p.player({...edition,season:0,episode:0}),{status:400});
  assert.throws(()=>p.catalogue({page:-1}),{status:400});
  assert.throws(()=>p.catalogue({type:'other'}),{status:400});
});
test('no redirects, video files, off-site frames, reflected API keys or upstream error bodies',async()=>{
  for(const embed of ['https://heiwastream.fr.bad.test/player','https://heiwastream.fr/video.mp4',
    'https://heiwastream.fr/player?secret='+fakeKey,'javascript:void(0)','data:text/html,test']){
    const p=createHeiwa(sample,fakeKey,{request:()=>Response.json({embed})});
    await assert.rejects(p.player({type:'film',id:'m33',lang:'VF'}));
  }
  for(const status of [301,401,429,503]){
    const p=createHeiwa(sample,fakeKey,{request:()=>new Response(fakeKey,{status})});
    await assert.rejects(p.catalogue(),{status:status===429?429:502});
  }
});
test('sessions cover all three partner endpoints, including revocations in flight',async t=>{
  let count=0;
  const partner=createHeiwa(sample,fakeKey,{request:(url,opts)=>{
    count++;
    if(url.pathname.includes('/viewer/'))access.sync([]);
    return fakePartner(url,opts);
  }});
  const {server,access}=createZap({origin:'https://zap.test',database:':memory:',partner,load:async()=>({zapRecords:()=>[]})});
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>server.close());
  const get=(path,cookie='')=>new Promise((ok,bad)=>{
    const req=request({host:'127.0.0.1',port:server.address().port,path,headers:{Host:'zap.test',Cookie:cookie}},res=>{
      let text='';res.on('data',d=>text+=d);res.on('end',()=>ok({text,headers:res.headers,status:res.statusCode}));
    });req.on('error',bad);req.end();
  });
  const paths=['/api/heiwa/catalogue?q=Blue%20Lock','/api/heiwa/episodes?id=a22','/api/heiwa/player?type=anime&id=a22&season=1&episode=1&lang=VF'];
  for(const path of paths)assert.equal((await get(path)).status,401);
  for(const path of ['/.zap-data/heiwastream.key','/worker/heiwa.mjs','/heiwastream.json'])assert.equal((await get(path)).status,404);
  assert.equal(count,0);
  access.sync(['user']);const token=access.issue('user'),cookie='__Host-zap='+access.exchange({token}).secret;
  const feed=await get(paths[0],cookie);assert.equal(feed.status,200);
  assert.match(feed.text,/Blue Lock/);assert.ok(!feed.text.includes(fakeKey));
  assert.match(feed.headers['content-security-policy'],/frame-src https:\/\/heiwastream\.fr https:\/\/www\.youtube-nocookie\.com;/);
  assert.equal((await get(paths[1],cookie)).status,200);
  const revoked=await get(paths[2],cookie);
  assert.equal(revoked.status,401);assert.ok(!revoked.text.includes('viewer'));
  assert.equal((await get(paths[0],cookie)).status,401);
});
