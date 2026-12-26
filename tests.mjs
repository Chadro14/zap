import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './cloudflare/worker.js';
const site='https://zap-rdc.altessemwamboko.workers.dev';
test('Official Worker only sends permitted paths and ZAP cookies to its fixed backend',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,init)=>{calls.push({url,...init});return new Response('ZAP')});
  const call=(path,options)=>worker.fetch(new Request(site+path,options));
  for(const path of ['/free.json','/catalogue.js','/api/titres/old','//example.com','/worker/index.mjs','/heiwa.js'])assert.equal((await call(path)).status,410);
  assert.equal((await call('/api/logout',{method:'POST',headers:{Origin:'https://other.test'}})).status,403);
  assert.equal(calls.length,0);
  assert.equal((await call('/?vue=explorer')).status,200);
  assert.equal(calls[0].url,'https://zap-rdc.apps.bot-hosting.cloud/?vue=explorer');
  await call('/api/claim',{method:'POST',headers:{Origin:site,Cookie:'test=1; __Host-zap-device=abc'}})
  assert.equal(calls[1].headers.get('Cookie'),'__Host-zap-device=abc');
  assert.equal(calls[1].headers.get('Origin'),'https://zap-rdc.apps.bot-hosting.cloud');
});
