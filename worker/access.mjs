import {scrypt,randomBytes,randomInt,createHash,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {stop} from './store.mjs';

const derive=promisify(scrypt);
const digest=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const week=7*24*3600;
const valid=/^[a-f0-9]{64}$/;
const unauthorized=()=>stop(401,'login');
const unavailable=()=>stop(400,'pairing');
const path=id=>'accounts/'+id+'.json';
const ticket=code=>'pair/'+digest(code)+'.json';
const readCookie=(request,name)=>(request.headers.get('cookie')||'').split(/;\s*/).find(x=>x.startsWith('__Host-'+name+'='))?.split('=')[1]||'';
const cookie=(name,value,seconds)=>'__Host-'+name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds;
const passwordHash=async(pass,salt)=>(await derive(pass,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024})).toString('hex');
const active=(account,hash,now)=>account?.sessions?.some(s=>s.hash===hash&&s.expires>now);
const publicUser=account=>({name:account.name});

export function createAccess(store,now=Date.now){
  const update=(key,change)=>store.update(key,change);
  async function limit(group,id,max){
    const bucket=Math.floor(now()/600000);
    await update('limits/'+digest(group+':'+id+':'+bucket)+'.json',row=>{
      if(row?.count>=max)stop(429,'slow');
      return {count:(row?.count||0)+1};
    });
  }
  async function session(req,required=true){
    const [id,secret]=readCookie(req,'xelbox').split('.');
    if(valid.test(id)&&valid.test(secret)){
      const account=await store.read(path(id)),hash=digest(secret);
      if(active(account,hash,now()))return {id,hash,user:publicUser(account)};
    }
    if(required)unauthorized();
    return null;
  }
  function add(account,hash,reset=false){
    const sessions=reset?[]:account.sessions.filter(s=>s.expires>now());
    if(sessions.length>=2)stop(409,'devices');
    return {...account,sessions:[...sessions,{hash,expires:now()+week*1000}]};
  }
  function connected(id,secret,account){
    return {body:{user:publicUser(account)},cookies:[cookie('xelbox',id+'.'+secret,week),cookie('screen','',0)]};
  }
  async function sign(op,data,ip){
    const {name,pass}=data;
    if(typeof name!=='string'||!/^[a-zA-Z0-9_-]{3,30}$/.test(name)||
       typeof pass!=='string'||pass.length<12||pass.length>128)stop(400,'credentials');
    const id=digest(name.toLowerCase()),secret=token(),hash=digest(secret);
    await limit('ip',ip,op==='register'?8:24);
    if(op==='register'){
      const salt=token(),password=await passwordHash(pass,salt);
      const account=await update(path(id),old=>{
        if(old)stop(409,'taken');
        return add({name,salt,password,sessions:[]},hash);
      });
      return connected(id,secret,account);
    }
    await limit('user',id,10);
    const record=await store.read(path(id));
    const candidate=await passwordHash(pass,record?.salt||token());
    if(!record||!timingSafeEqual(Buffer.from(record.password,'hex'),Buffer.from(candidate,'hex')))unauthorized();
    const account=await update(path(id),entry=>{
      if(entry?.password!==candidate)unauthorized();
      return add(entry,hash,data.reset===true);
    });
    return connected(id,secret,account);
  }
  async function action(op,req,data,ip){
    if(op==='session')return {body:{user:(await session(req,false))?.user??null}};
    if(op==='register'||op==='login')return sign(op,data,ip);
    if(op==='logout'){
      const s=await session(req,false);
      if(s)await update(path(s.id),account=>{
        if(!active(account,s.hash,now()))unauthorized();
        return {...account,sessions:data.all===true?[]:account.sessions.filter(x=>x.hash!==s.hash)};
      });
      return {body:{user:null},cookies:[cookie('xelbox','',0),cookie('screen','',0)]};
    }
    if(op==='pair'){
      await limit('screen',ip,8);
      const code=String(randomInt(10000000,100000000)),secret=token();
      const entry=await update(ticket(code),old=>{
        if(old?.expires>now())stop(409,'conflict');
        return {proof:digest(secret),expires:now()+300000};
      });
      return {body:{code,expires:entry.expires},cookies:[cookie('screen',secret,300)]};
    }
    const {code}=data;
    if(typeof code!=='string'||!/^[1-9]\d{7}$/.test(code))unavailable();
    const key=ticket(code);
    if(op==='approve'){
      const s=await session(req);
      await limit('approval',s.id,6);
      await update(key,row=>{
        if(!row||row.expires<=now()||row.claimed||row.id)unavailable();
        return {...row,id:s.id,by:s.hash};
      });
      return {body:{approved:true}};
    }
    if(op!=='claim')stop(404,'unknown');
    const secret=readCookie(req,'screen');
    if(!valid.test(secret))unavailable();
    const proof=digest(secret);
    const row=await update(key,entry=>{
      if(!entry?.id||entry.expires<=now()||entry.proof!==proof||entry.claimed)unavailable();
      return {id:entry.id,by:entry.by,claimed:true,expires:entry.expires};
    });
    const next=token();
    const account=await update(path(row.id),entry=>{
      if(!active(entry,row.by,now())||row.expires<=now())unavailable();
      return add(entry,digest(next));
    });
    return connected(row.id,next,account);
  }
  return {action,session};
}
