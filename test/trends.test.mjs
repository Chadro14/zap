import test from 'node:test';
import assert from 'node:assert/strict';
import {createZap} from '../worker/index.mjs';
test('Public charts only return Omega metadata, with a last-known selection during outages',async t=>{
 const omega={async search(){throw Error('offline')}};
 const {server}=createZap({origin:'https://zap.test',database:':memory:',omega});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 t.after(()=>server.close());
 const {request}=await import('node:http');
 const read=path=>new Promise((resolve,reject)=>{
   const r=request({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'zap.test'}},res=>{
    let s='';res.on('data',p=>s+=p);res.on('end',()=>resolve([res.statusCode,JSON.parse(s)]))
   });r.on('error',reject);r.end();
 });
 for(const kind of ['movie','tv','anime']){
   const [code,result]=await read('/api/trends?kind='+kind);
   assert.equal(code,200);assert.ok(result.stored&&result.items.length>0);
   assert.ok(result.items.every(r=>r.kind===kind&&r.title));
   assert.doesNotMatch(JSON.stringify(result),/youtube|heiwa|streams|token=|embed_/i);
 }
 assert.equal((await read('/api/trends?kind=movie&q=foo'))[0],400);
 assert.equal((await read('/api/omega/detail?kind=movie&id=1'))[0],401);
});
