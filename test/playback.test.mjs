import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {route,ZapAuth} from '../worker/index.mjs';
import manifest from '../catalogue-manifest.json' with {type:'json'};
const origin='https://zap.example.invalid',secret='fixture-only-key-12345678901234567890123456789012';
const manifestSecret='fixture-only-manifest-key-12345678901234567890';
const bytes=new Uint8Array([1,2,3,4,5,6,7,8]); // synthetic bytes; no protected media is used.
test('Règles de lecture et vrais jetons SQLite : deux appareils, droit CD et Range',async t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const auth=new ZapAuth({storage:{
    sql:{exec(sql,...args){if(sql.trim().split(';').filter(s=>s.trim()).length>1){db.exec(sql);return {toArray:()=>[]};}const rows=db.prepare(sql).all(...args);return {toArray:()=>rows};}},
    transactionSync(cb){db.exec('BEGIN IMMEDIATE');try{const result=cb();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
  }},{});
  let calls=0,proofValid=true;
  const env={
    ZAP_AUTH:{idFromName:x=>x,get:()=>({fetch:r=>auth.fetch(r)})},ZAP_SAYURI_SECRET:secret,
    SAYURI_MANIFEST_URL:'https://sayuri.example.invalid/playback-integration',SAYURI_MANIFEST_TOKEN:manifestSecret,
    ZAP_PLAYBACK:{fetch:async req=>{
      calls++;const path=new URL(req.url).pathname;
      if(path==='/resolve/01')return Response.json({id:'01',rightsStatus:'authorized',territory:proofValid?'CD':'OTHER',available:true,contentType:'video/mp4',rightsEvidence:'fixture-synthetic-media'});
      assert.equal(path,'/media/01');
      const range=req.headers.get('Range');
      if(range==='bytes=2-4')return new Response(bytes.slice(2,5),{status:206,headers:{'Content-Type':'video/mp4','Content-Range':'bytes 2-4/8','Content-Length':'3','Accept-Ranges':'bytes'}});
      return new Response(req.method==='HEAD'?null:bytes,{headers:{'Content-Type':'video/mp4','Content-Length':'8','Accept-Ranges':'bytes'}});
    }}
  };
  const network=async()=>Response.json({version:1,items:manifest.items.map(w=>w.id==='01'?{...w,rightsStatus:'authorized',source:'https://example.invalid/not-allowed'}:w)});
  const req=(path,{method='GET',body,raw,cookie='',headers={}}={})=>route(new Request(origin+path,{
    method,headers:{'CF-Connecting-IP':'203.0.113.9',...(cookie?{Cookie:cookie}:{}),...headers,...(method==='POST'?{'Content-Type':'application/json'}:{})},
    ...(method==='POST'?{body:raw??JSON.stringify(body||{})}:{})
  }),env,network);
  const account=randomBytes(32).toString('base64url');
  async function pair(){
    const start=await req('/api/auth/request',{method:'POST',body:{}});assert.equal(start.status,200);
    const challenge=await start.json(),device=start.headers.getSetCookie()[0].split(';')[0];
    const raw=JSON.stringify({code:challenge.code,accountId:account}),timestamp=String(Math.floor(Date.now()/1000)),nonce=randomBytes(16).toString('base64url');
    const signed=createHmac('sha256',secret).update(timestamp+'\n'+nonce+'\nPOST\n/api/auth/confirm\n'+raw).digest('hex');
    assert.equal((await req('/api/auth/confirm',{method:'POST',raw,headers:{'X-Zap-Timestamp':timestamp,'X-Zap-Nonce':nonce,'X-Zap-Signature':signed}})).status,200);
    const end=await req('/api/auth/redeem',{method:'POST',body:{challengeId:challenge.challengeId,token:challenge.token},cookie:device});
    const cookie=end.ok?end.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '):device;
    return {status:end.status,cookie,device};
  }
  assert.equal((await req('/api/titres/01/media')).status,401);
  assert.equal((await req('/api/titres/02/media')).status,403);
  assert.equal(calls,0);
  const first=await pair(),second=await pair(),third=await pair();
  assert.deepEqual([first.status,second.status,third.status],[200,200,409]);
  assert.equal((await req('/api/titres/01/media',{cookie:third.cookie})).status,401);
  const session=first.cookie.split('; ').find(x=>x.startsWith('__Host-zap_session='));
  assert.equal((await req('/api/titres/01/media',{cookie:second.device+'; '+session})).status,401);
  assert.equal((await req('/api/titres/02/media',{cookie:first.cookie})).status,403);
  assert.equal(calls,0);
  const metadata=await(await req('/api/titres/01',{cookie:first.cookie})).json();assert.ok(!Object.hasOwn(metadata,'source')&&!Object.hasOwn(metadata,'media'));
  proofValid=false;assert.equal((await req('/api/titres/01/media',{cookie:first.cookie})).status,503);
  proofValid=true;
  const descriptor=await(await req('/api/titres/01/playback',{cookie:first.cookie})).json();
  assert.deepEqual(descriptor,{media:'/api/titres/01/media',contentType:'video/mp4'});
  const full=await req(descriptor.media,{cookie:first.cookie});
  assert.equal(full.status,200);assert.equal(full.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()),bytes);
  const partial=await req(descriptor.media,{cookie:second.cookie,headers:{Range:'bytes=2-4'}});
  assert.equal(partial.status,206);assert.equal(partial.headers.get('Content-Range'),'bytes 2-4/8');
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()),bytes.slice(2,5));
  assert.equal((await req(descriptor.media,{cookie:first.cookie,headers:{Range:'bytes=0-1,2-3'}})).status,416);
  await req('/api/auth/revoke',{method:'POST',body:{},cookie:first.cookie});
  assert.equal((await req(descriptor.media,{cookie:first.cookie})).status,401);
});
