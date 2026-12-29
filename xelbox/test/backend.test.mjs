import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {memory} from './memory.mjs';
import {createXelbox} from '../worker/index.mjs';
import {privateStore} from '../worker/store.mjs';
import {createLibrary} from '../worker/editions.mjs';
import {BlobPreconditionFailedError} from '@vercel/blob';

const origin='https://xelbox.test';
const credentials=()=>({name:'test-'+randomBytes(4).toString('hex'),pass:randomBytes(20).toString('hex')});
function setup(extra={}){
  const store=memory();
  let time=Date.now();
  const handle=createXelbox({store,now:()=>time,...extra});
  async function call(op,data,cookie='',headers={}){
    const result=await handle(new Request(origin+'/api/xelbox?op='+op,{
      headers:{cookie,origin,'content-type':'application/json',...headers},
      ...(data?{method:'POST',body:JSON.stringify(data)}:{})
    }));
    assert.match(result.headers.get('cache-control'),/no-store/);
    const cookies=result.headers.getSetCookie();
    return {status:result.status,body:await result.json(),cookie:cookies[0]?.split(';')[0],cookies};
  }
  return {store,call,advance:ms=>{time+=ms}};
}
test('Fail closed when private storage is missing or fails, never echo an exception',async()=>{
  const unavailable={async read(){throw Error('internal')}};
  for(const store of [undefined,unavailable]){
    const r=await setup({store}).call('session',null,'__Host-xelbox='+'0'.repeat(64)+'.'+'1'.repeat(64));
    assert.equal(r.status,503);assert.deepEqual(r.body,{error:'storage'});
  }
});
test('Reject untrusted origins, wrong methods, oversized requests and invalid credentials',async()=>{
  const {call}=setup(),data=credentials();
  assert.equal((await call('register',data,'',{origin:'https://other.test'})).status,403);
  assert.equal((await call('register',data,'',{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await call('register',data,'',{'content-type':'text/plain'})).status,415);
  assert.equal((await call('login')).status,405);
  assert.equal((await call('login',{pass:'x'.repeat(2400)})).status,413);
  assert.equal((await call('register',{...data,pass:'short'})).status,400);
  assert.equal((await call('register',{...data,name:'../unsafe'})).status,400);
  assert.equal((await call('search&kind=movie&q=abc')).status,401);
  assert.equal((await call('play&kind=movie&id=12')).status,401);
});
test('Password and cookie secrets stay out of storage, sessions expire and can be revoked',async()=>{
  const {call,store,advance}=setup(),data=credentials();
  const r=await call('register',data);
  assert.equal(r.status,200);
  assert.match(r.cookies[0],/^__Host-xelbox=.*Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800$/);
  const json=JSON.stringify([...store.map]);
  for(const secret of [data.pass,r.cookie.split('.')[1]])assert.equal(json.includes(secret),false);
  assert.deepEqual((await call('session',null,r.cookie)).body,{user:{name:data.name}});
  assert.equal((await call('register',{...data,name:data.name.toUpperCase()})).status,409);
  assert.equal((await call('login',{...data,pass:credentials().pass})).status,401);
  const second=await call('login',data);
  assert.equal((await call('login',data)).body.error,'devices');
  const reset=await call('login',{...data,reset:true});
  assert.equal(reset.status,200);
  assert.equal((await call('session',null,second.cookie)).body.user,null);
  assert.equal((await call('logout',{},reset.cookie)).status,200);
  assert.equal((await call('session',null,reset.cookie)).body.user,null);
  const next=await call('login',data);
  advance(604800000);
  assert.equal((await call('session',null,next.cookie)).body.user,null);
});
test('One-time TV approval requires a bound browser, live session and unexpired code',async()=>{
  const {call,advance}=setup(),phone=await call('register',credentials());
  const tv=await call('pair',{}),code={code:tv.body.code};
  assert.equal((await call('claim',code,tv.cookie)).status,400);
  assert.equal((await call('approve',code)).status,401);
  assert.equal((await call('approve',code,phone.cookie)).status,200);
  assert.equal((await call('claim',code,phone.cookie)).status,400);
  const attempts=await Promise.all([call('claim',code,tv.cookie),call('claim',code,tv.cookie)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400]);
  const connected=attempts.find(r=>r.status===200);
  assert.deepEqual(connected.body,phone.body);
  const next=await call('pair',{});
  advance(300001);
  assert.equal((await call('approve',{code:next.body.code},phone.cookie)).status,400);
  const pending=await call('pair',{}),data={code:pending.body.code};
  await call('approve',data,phone.cookie);
  await call('logout',{all:true},phone.cookie);
  assert.equal((await call('claim',data,pending.cookie)).status,400);
  assert.equal((await call('session',null,connected.cookie)).body.user,null);
});
test('Pairing has a persistent quota',async()=>{
  const {call}=setup();
  for(let i=0;i<8;i++)assert.equal((await call('pair',{})).status,200);
  assert.equal((await call('pair',{})).status,429);
});
test('Re-check the session after the provider responds',async()=>{
  const {call}=setup({omega:{async search(){
    await call('logout',{},r.cookie);return {items:[]};
  }}});
  const r=await call('register',credentials());
  assert.equal((await call('search&kind=movie&q=hello',null,r.cookie)).status,401);
});
test('Blob writes retry precondition conflicts against the latest private version',async()=>{
  let version=1;
  const store=privateStore({
    read:async(key,options)=>{
      assert.deepEqual(options,{access:'private',useCache:false});
      return {statusCode:200,blob:{etag:String(version)},stream:Response.json({count:version}).body};
    },
    write:async(key,value,opts)=>{
      assert.equal(opts.ifMatch,String(version));assert.equal(opts.access,'private');
      assert.equal(opts.allowOverwrite,true);assert.equal(opts.addRandomSuffix,false);
      if(version++===1)throw new BlobPreconditionFailedError();
    }
  });
  assert.deepEqual(await store.update('accounts/test',row=>({count:row.count+1})),{count:3});
});
test('Verified edition only, expired checks and unknown media fail closed',async()=>{
  const now=Date.now(),key='movie:1';
  const row={key,url:'https://archive.org/download/example/test.mp4',bytes:12345,etag:'"test"',version:'VF',
    licence:'fixture',credit:'unit test',evidence:'unit test',publicDistribution:true,territories:['CD'],
    testedFrom:'CD',checked:now,expires:now+900000,full:true};
  const request=async()=>new Response(null,{headers:{'content-length':'12345','content-type':'video/mp4','accept-ranges':'bytes',etag:'"test"'}});
  for(const changes of [{territories:['FR']},{full:false},{evidence:''},{expires:0},{checked:0},{testedFrom:'FR'},
    {url:'https://archive.org.other.test/download/example/test.mp4'},{bytes:20},{etag:'"changed"'}]){
    assert.equal(await createLibrary({rows:[{...row,...changes}],request}).check(key),null);
  }
  const library=createLibrary({rows:[row],request});
  const {call}=setup({library}),login=await call('register',credentials());
  assert.deepEqual((await call('availability',null,login.cookie)).body.items,[{key,version:'VF'}]);
  assert.equal((await call('play&kind=movie&id=1',null,login.cookie)).body.url,row.url);
  assert.equal((await call('play&kind=movie&id=2',null,login.cookie)).status,404);
  assert.equal((await call('play&kind=movie&id=../x',null,login.cookie)).status,400);
  assert.deepEqual(await createLibrary().list(),[]);
});
