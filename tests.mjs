import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './cloudflare/worker.js';
test('old ZAP no longer publishes the list or player links',async()=>{
  const f=path=>worker.fetch(new Request('https://old.example'+path));
  for(const path of ['/api/catalogue','/catalogue.js','/api/titres/ada','/zap.js'])assert.equal((await f(path)).status,410);
  const r=await f('/');
  assert.equal(r.status,302);
  assert.equal(r.headers.get('Location'),'https://zap-rdc.apps.bot-hosting.cloud/');
});
