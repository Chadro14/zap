import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccess} from '../worker/access.mjs';
import {createZap} from '../worker/index.mjs';

test('a private grant is one-time, expires, caps screens and fails closed on revocation',()=>{
  let t=1000;
  const a=createAccess({database:':memory:',now:()=>t});
  assert.equal(a.issue('u'),null);
  a.sync(['u']);
  const old=a.issue('u'),token=a.issue('u');
  assert.equal(a.exchange({token:old}).error,'expired');
  const x=a.exchange({token});
  assert.ok(a.check(x.secret));
  assert.equal(a.exchange({token}).error,'expired');
  const pair=a.pair();
  assert.equal(a.exchange({code:pair.code,proof:'guess'}).error,'expired');
  assert.ok(a.exchange({code:pair.code,proof:pair.secret}).pending);
  assert.equal(a.authorize('u',pair.code),'ok');
  assert.equal(a.authorize('u',pair.code),'invalid');
  const y=a.exchange({code:pair.code,proof:pair.secret});
  assert.ok(a.check(y.secret));
  assert.equal(a.exchange({code:pair.code,proof:pair.secret}).error,'expired');
  const third=a.issue('u');
  assert.equal(a.exchange({token:third}).error,'limit');
  a.logout(x.secret);assert.ok(a.exchange({token:third}).secret);
  t+=26000;assert.equal(a.check(y.secret),null);
  a.sync(['u']);assert.ok(a.check(y.secret));
  const stale=a.issue('u'),expired=a.pair();t+=600001;a.sync(['u']);
  assert.equal(a.exchange({token:stale}).error,'expired');
  assert.equal(a.authorize('u',expired.code),'invalid');
  a.sync([]);a.sync(['u']);assert.equal(a.check(y.secret),null);
  a.close();
});

test('origin, cookie, stream allowlist, expired access, private catalogue protected',async t=>{
  const origin='https://zap.test';
  const {server,access}=createZap({origin,database:':memory:',load:async()=>({
    zapRecords:()=>[{id:'1',code:'01',title:'A',entry:{file:'test',credit:'CC0',sources:['a/ae/test.webm']}}],
    resolveStreams:async()=>['https://archive.org/download/allowed/test.mp4','https://other.test/not-allowed.mp4']
  })});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>server.close());
  const {request}=await import('node:http');
  const call=(path,body,cookie='',site=origin)=>new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path,method:body?'POST':'GET',headers:{
      Host:'zap.test',Origin:site,Cookie:cookie,'Content-Type':'application/json'
    }},res=>{
      let data='';res.on('data',c=>data+=c);res.on('end',()=>resolve({data,headers:res.headers,status:res.statusCode}));
    });
    req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
  });
  for(const removed of ['/free.json','/free.js','/heiwa.js','/trends.json'])assert.equal((await call(removed)).status,404);
  const free=await call('/');
  assert.equal(free.status,200);
  assert.doesNotMatch(free.data,/youtube|heiwa|iframe/i);
  assert.equal(free.headers['set-cookie'],undefined);
  assert.equal(JSON.parse((await call('/api/health')).data).version,6);
  assert.match(free.headers['content-security-policy'],/frame-src 'none';/);
  assert.equal(free.headers['referrer-policy'],'strict-origin-when-cross-origin');
  assert.equal((await call('/api/catalogue')).status,401);
  assert.equal((await call('/api/play/1')).status,401);
  for (const p of ['/catalogue.js','/worker/access.mjs','/.zap.json','/.env','/.zap-data/sessions.sqlite']) assert.equal((await call(p)).status,404);
  access.sync(['u']);
  const token=access.issue('u');
  assert.equal((await call('/api/link',{token},'','https://other.test')).status,403);
  const result=await call('/api/link',{token});
  assert.equal(result.status,200);
  const raw=result.headers['set-cookie'][0];
  assert.match(raw,/Secure; HttpOnly; SameSite=Strict/);
  const cookie=raw.split(';')[0];
  assert.equal((await call('/api/link',{token})).status,403);
  const list=await call('/api/catalogue',null,cookie);
  assert.equal(list.status,200);
  assert.match(list.headers['cache-control'],/no-store/);
  assert.equal(JSON.parse(list.data).source,'omega');
  assert.equal(JSON.parse(list.data).items,undefined);
  assert.equal((await call('/api/heiwa/catalogue',null,cookie)).status,404);
  const play=await call('/api/play/1',null,cookie);
  assert.equal(play.status,404);
  access.sync([]);
  assert.equal((await call('/api/play/1',null,cookie)).status,401);
});
