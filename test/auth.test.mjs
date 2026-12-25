import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createAuthHandler, verifyZapSession, ZapAuth } from '../worker/auth.mjs';

const ORIGIN='https://zap.example.invalid';
const SECRET='test-key-ONLY-123456789012345678901234567890';
const DEVICE='__Host-zap_device';
const SESSION='__Host-zap_session';
const IP='203.0.113.50';
const account=() => randomBytes(32).toString('base64url');
function fixture(t) {
  // Exercise the real production adapter and SQL in genuine embedded SQLite.
  // Only the Cloudflare storage/namespace facade is mocked; no WhatsApp traffic.
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const ctx={storage:{
    sql:{
      exec(sql,...args) {
        if (sql.trim().split(';').filter(s=>s.trim()).length>1) { db.exec(sql); return { toArray:()=>[] }; }
        const rows=db.prepare(sql).all(...args);
        return { toArray:()=>rows };
      },
    },
    transactionSync(cb){
      db.exec('BEGIN IMMEDIATE');
      try { const result=cb(); db.exec('COMMIT'); return result; }
      catch(error){db.exec('ROLLBACK');throw error;}
    },
  }};
  const auth=new ZapAuth(ctx,{});
  const env={ZAP_SAYURI_SECRET:SECRET,ZAP_AUTH:{idFromName:x=>x,get:()=>({fetch:r=>auth.fetch(r)})}};
  function req(path, {body={}, raw, method='POST', cookies='', headers={}, origin=ORIGIN}={}) {
    return new Request(origin+path,{
      method,
      headers:{'Content-Type':'application/json','CF-Connecting-IP':IP,...(cookies?{Cookie:cookies}:{}),...headers},
      ...(method==='GET'||method==='HEAD'?{}:{body:raw??JSON.stringify(body)}),
    });
  }
  const post=(action,body={},cookies='',headers={}) => createAuthHandler(req('/api/auth/'+action,{body,cookies,headers}),env);
  const verify=(cookies,envOverride=env)=>verifyZapSession(req('/film/test',{method:'GET',cookies}),envOverride);
  async function start(cookies='',ip=IP) {
    const r=await post('request',{},cookies,{'CF-Connecting-IP':ip});
    assert.equal(r.status,200);
    const values=await r.json();
    const set=r.headers.getSetCookie();
    assert.equal(set.length,1);
    assert.match(set[0],/^__Host-zap_device=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict$/);
    return {...values, cookie:set[0].split(';')[0]};
  }
  function signed(body,{nonce=randomBytes(16).toString('base64url'),timestamp=String(Math.floor(Date.now()/1000)),tamper,secret=SECRET,ip=IP}={}) {
    const raw=JSON.stringify(body);
    const signature=createHmac('sha256',secret).update(`${timestamp}\n${nonce}\nPOST\n/api/auth/confirm\n${raw}`).digest('hex');
    return req('/api/auth/confirm',{raw:tamper??raw,headers:{'X-Zap-Nonce':nonce,'X-Zap-Timestamp':timestamp,'X-Zap-Signature':signature,'CF-Connecting-IP':ip}});
  }
  const confirm=(body,options)=>createAuthHandler(signed(body,options),env);
  const redeem=(challenge,ip=IP)=>post('redeem',{challengeId:challenge.challengeId,token:challenge.token},challenge.cookie,{'CF-Connecting-IP':ip});
  async function deviceSession(challenge,accountId,ip=IP){
    assert.equal((await confirm({code:challenge.code,accountId})).status,200);
    const r=await redeem(challenge,ip);
    assert.equal(r.status,200);
    const set=r.headers.getSetCookie();
    assert.equal(set.length,2);
    assert.match(set.find(x=>x.startsWith(SESSION+'=')),/^__Host-zap_session=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict$/);
    return set.map(x=>x.split(';')[0]).join('; ');
  }
  return {db,env,req,post,verify,start,signed,confirm,redeem,deviceSession};
}

test('fail closed: missing secret/binding, wrong path/method/origin, unavailable storage',async t=>{
 const f=fixture(t);
 assert.equal(await createAuthHandler(f.req('/foo'),f.env),null);
 assert.equal((await createAuthHandler(f.req('/api/auth/not-an-endpoint'),f.env)).status,404);
 assert.equal((await createAuthHandler(f.req('/api/auth/request',{method:'GET'}),f.env)).status,405);
 assert.equal((await createAuthHandler(f.req('/api/auth/request',{origin:'http://zap.example.invalid'}),f.env)).status,503);
 assert.equal((await createAuthHandler(f.req('/api/auth/request'),{})).status,503);
 assert.equal((await createAuthHandler(f.req('/api/auth/request'),{...f.env,ZAP_SAYURI_SECRET:'short'})).status,503);
 assert.equal((await f.post('request',{},'',{Origin:'https://evil.invalid'})).status,403);
 assert.equal((await f.post('request',{},'',{'Sec-Fetch-Site':'same-site'})).status,403);
 assert.equal((await f.post('request',{phone:'do-not-supply'})).status,400);
 const broken={...f.env,ZAP_AUTH:{idFromName:x=>x,get:()=>{throw Error('broken')}}};
 assert.equal((await createAuthHandler(f.req('/api/auth/request'),broken)).status,503);
 assert.equal(await f.verify('',broken),false);
});

test('ten-minute token, status pending, forged/tricked callbacks rejected; HMAC binds full body path',async t=>{
 const f=fixture(t);
 const start=Date.now();
 const c=await f.start();
 assert.match(c.challengeId,/^[A-Za-z0-9_-]{22}$/);
 assert.match(c.code,/^[0-9A-HJKMNP-TV-Z]{8}$/);
 assert.match(c.token,/^[A-Za-z0-9_-]{43}$/);
 assert.ok(c.expiresAt>=start+600000&&c.expiresAt<=Date.now()+600000);
 assert.equal((await f.post('status',{challengeId:c.challengeId},c.cookie)).headers.get('Cache-Control'),'no-store, private, max-age=0');
 assert.equal((await (await f.post('status',{challengeId:c.challengeId},c.cookie)).json()).status,'pending');
 assert.equal((await f.redeem(c)).status,403);
 const a=account(), body={code:c.code,accountId:a};
 assert.equal((await f.post('confirm',body)).status,403);
 assert.equal((await f.confirm(body,{secret:'wrong-secret'})).status,403);
 assert.equal((await f.confirm(body,{timestamp:String(Math.floor(Date.now()/1000)-31)})).status,403);
 assert.equal((await f.confirm(body,{tamper:JSON.stringify({...body,accountId:account()})})).status,403);
 assert.equal((await f.confirm({...body,accountId:'+243999999999'})).status,400);
 assert.equal((await (await f.post('status',{challengeId:c.challengeId},c.cookie)).json()).status,'pending');
});

test('real signed callback one-time and non-repeatable; device-bound token single-use; privacy',async t=>{
 const f=fixture(t),c=await f.start(), a=account();
 const body={code:c.code,accountId:a};
 const nonce=randomBytes(16).toString('base64url');
 assert.equal((await f.confirm(body,{nonce})).status,200);
 assert.equal((await f.confirm(body,{nonce})).status,409);
 const bad=await f.confirm({...body,accountId:account()});
 assert.equal(bad.status,409);
 assert.equal((await f.post('status',{challengeId:c.challengeId},c.cookie)).status,200);
 const stranger=await f.start('');
 assert.equal((await f.post('status',{challengeId:c.challengeId},stranger.cookie)).status,404);
 assert.equal((await f.redeem({...c,cookie:stranger.cookie})).status,404);
 assert.equal((await f.redeem({...c,token:randomBytes(32).toString('base64url')})).status,404);
 const r=await f.redeem(c);
 assert.equal(r.status,200);
 assert.equal(r.headers.getSetCookie().length,2);
 const cookies=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 assert.equal(await f.verify(cookies),true);
 assert.equal(await f.verify(c.cookie),false);
 const session=cookies.split('; ').find(x=>x.startsWith(SESSION+'='));
 assert.equal(await f.verify(session),false);
 assert.equal(await f.verify(session+'; '+stranger.cookie),false);
 assert.equal(await f.verify(cookies+'; '+session),false); // duplicate cookie rejected
 assert.equal((await f.redeem(c)).status,409);
 assert.equal((await f.post('status',{challengeId:c.challengeId},c.cookie)).status,409);
 const dbRows=['challenges','sessions','nonces','rates'].map(table=>f.db.prepare('SELECT * FROM '+table).all());
 const rowJSON=JSON.stringify(dbRows);
 for (const raw of [c.code,c.token,a,nonce,...cookies.split('; ').map(s=>s.substring(s.indexOf('=')+1)),IP]) assert.ok(!rowJSON.includes(raw), 'must store hashes only');
});

test('two devices maximum under concurrent redemption, same-device refresh and revocation',async t=>{
 const f=fixture(t), a=account();
 const [a1,a2,a3] = await Promise.all([f.start('', '203.0.113.1'),f.start('', '203.0.113.2'),f.start('', '203.0.113.3')]);
 for (const c of [a1,a2,a3]) assert.equal((await f.confirm({code:c.code,accountId:a})).status,200);
 const results=await Promise.all([f.redeem(a1),f.redeem(a2),f.redeem(a3)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,200,409]);
 const active=results.filter(r=>r.ok).map(r=>r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '));
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,2);
 const blockedIndex=results.findIndex(r=>!r.ok);
 const [first,second]=active;
 assert.equal(await f.verify(first),true);
 assert.equal(await f.verify(second),true);
 const renewal=await f.start(first);
 const renewed=await f.deviceSession(renewal,a);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,2);
 assert.equal(await f.verify(first),false);
 assert.equal(await f.verify(renewed),true);
 const revoke=await f.post('revoke',{},renewed);
 assert.equal(revoke.status,200);
 assert.match(revoke.headers.getSetCookie()[0],/^__Host-zap_session=; Path=\/; Max-Age=0; HttpOnly; Secure; SameSite=Strict$/);
 assert.equal(await f.verify(renewed),false);
 assert.equal(await f.verify(second),true);
 assert.equal((await f.redeem([a1,a2,a3][blockedIndex])).status,200);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,2);
});

test('expiration fails even without cleanup; expiry frees slots',async t=>{
 const f=fixture(t),a=account();
 const c=await f.start();
 const old=Date.now;
 let now=old();
 try {
   Date.now=()=>now;
   now=c.expiresAt;
   assert.equal((await f.confirm({code:c.code,accountId:a})).status,404);
   assert.equal((await f.redeem(c)).status,404);
   const d=await f.start('', '203.0.113.7');
   const cookies=await f.deviceSession(d,a);
   assert.equal(await f.verify(cookies),true);
   now+=30*86400000;
   assert.equal(await f.verify(cookies),false);
   const next=await f.start('', '203.0.113.7');
   assert.ok(await f.deviceSession(next,a));
   assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,1);
 } finally { Date.now=old; }
});

test('rates limit repeated request and status, reject malformed or oversize bodies',async t=>{
 const f=fixture(t),c=await f.start();
 for(let i=0;i<4;i++) assert.equal((await f.post('request',{},c.cookie)).status,200);
 assert.equal((await f.post('request',{},c.cookie)).status,429);
 for(let i=0;i<35;i++) assert.equal((await f.post('status',{challengeId:c.challengeId},c.cookie)).status,200);
 assert.equal((await f.post('status',{challengeId:c.challengeId},c.cookie)).status,429);
 assert.equal((await createAuthHandler(f.req('/api/auth/request',{raw:'x'.repeat(4097)}),f.env)).status,400);
 assert.equal((await createAuthHandler(f.req('/api/auth/request',{raw:'[]'}),f.env)).status,400);
 assert.equal((await f.post('request',{},'',{'Content-Type':'text/plain'})).status,400);
 assert.equal((await f.post('request',{},'',{'CF-Connecting-IP':'bogus'})).status,503);
});

test('failed SQL writes roll back token consumption and account/session mutations atomically',async t=>{
 const f=fixture(t),a=account(), c=await f.start();
 assert.equal((await f.confirm({code:c.code,accountId:a})).status,200);
 f.db.exec("CREATE TRIGGER deny_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'test'); END;");
 assert.equal((await f.redeem(c)).status,503);
 assert.equal(f.db.prepare('SELECT consumed FROM challenges WHERE id=?').get(c.challengeId).consumed,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,0);
 f.db.exec("DROP TRIGGER deny_session");
 assert.equal((await f.redeem(c)).status,200);
});

test('browser IP quotas and invalid challenge lookups are throttled',async t=>{
 const f=fixture(t),c=await f.start();
 for(let i=0;i<7;i++) assert.equal((await f.post('request')).status,200);
 assert.equal((await f.post('request')).status,429);
 for(let i=0;i<200;i++){
   assert.equal((await f.post('status',{challengeId:randomBytes(16).toString('base64url')},c.cookie)).status,404);
 }
 assert.equal((await f.post('status',{challengeId:c.challengeId},c.cookie)).status,429);
});

test('trusted confirmations limited by account, IP and global quotas, including invalid guessed codes',async t=>{
 const f=fixture(t),a=account();
 for(let i=0;i<12;i++){
   assert.equal((await f.confirm({code:'ABCDEFGH',accountId:a})).status,404);
 }
 assert.equal((await f.confirm({code:'ABCDEFGH',accountId:a})).status,429);
 for(let i=0;i<88;i++){
   assert.equal((await f.confirm({code:'ABCDEFGH',accountId:account()})).status,404);
 }
 assert.equal((await f.confirm({code:'ABCDEFGH',accountId:account()})).status,429);
 for(let i=0;i<200;i++){
   assert.equal((await f.confirm({code:'ABCDEFGH',accountId:account()},{ip:'2001:db8::'+(i+1).toString(16)})).status,404);
 }
 assert.equal((await f.confirm({code:'ABCDEFGH',accountId:account()},{ip:'2001:db8:1::1'})).status,429);
});

test('a captured valid signed callback is rejected after its nonce window',async t=>{
 const f=fixture(t),c=await f.start(),body={code:c.code,accountId:account()};
 const original=Date.now;
 let now=original();
 const timestamp=String(Math.floor(now/1000)),nonce=randomBytes(16).toString('base64url');
 try{
   Date.now=()=>now;
   assert.equal((await f.confirm(body,{timestamp,nonce})).status,200);
   assert.equal((await f.confirm(body,{timestamp,nonce})).status,409);
   now+=121000;
   assert.equal((await f.confirm(body,{timestamp,nonce})).status,403);
 } finally {Date.now=original;}
});
