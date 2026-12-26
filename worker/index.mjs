import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createAccess} from './access.mjs';
import {createOmega} from './omega.mjs';
import {allowed} from './providers.mjs';

const session='__Host-zap', pairing='__Host-zap-device';
const cookie=(name,value,seconds)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds;
const read=(req,name)=>(req.headers.cookie||'').split(/; */).find(c=>c.startsWith(name+'='))?.slice(name.length+1);
const types={'omega.js':'text/javascript','tmdb.svg':'image/svg+xml','index.html':'text/html','zap.js':'text/javascript','lecteur.js':'text/javascript','style.css':'text/css','cinema.svg':'image/svg+xml'};
const policy="default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; frame-src 'none'; img-src 'self' https://image.tmdb.org https://firebasestorage.googleapis.com https://uqzgjynwptugfybzuaiv.supabase.co; media-src https://archive.org https://*.archive.org";
const error=(status,code)=>Object.assign(new Error(code),{status,code});
async function body(req) {
  if (req.headers['content-type']?.split(';')[0]!=='application/json') throw error(415,'json');
  let raw='';
  for await (const part of req) {
    if (raw.length+part.length>1024) throw error(413,'size');
    raw+=part;
  }
  try {
    const data=JSON.parse(raw);
    if(data && typeof data==='object' && !Array.isArray(data)) return data;
  } catch {}
  throw error(400,'json');
}
export function createZap({origin,database,load,now=Date.now,omega=createOmega()}) {
  const canonical=new URL(origin);
  if(canonical.protocol!=='https:' || canonical.origin!==origin) throw Error('Invalid ZAP origin');
  const assets=new Map(Object.entries(types).map(([file,type])=>['/'+file,{
    type,bytes:readFileSync(new URL('../'+file,import.meta.url))}]));
  const fallback=JSON.parse(readFileSync(new URL('../trends.json',import.meta.url),'utf8'));
  const trends=new Map();
  async function discover(kind){
    if(!['anime','tv','movie'].includes(kind))throw error(400,'selection');
    const last=trends.get(kind);
    if(last&&last.until>now())return last.value;
    try{
      const page=await omega.search(kind);
      const items=page.charts||page.items;
      if(!items.length)throw error(502,'empty');
      const value={items,stored:false};
      trends.set(kind,{value,until:now()+300000});
      return value;
    }catch{
      const value={items:last?.value.items||fallback[kind],stored:true};
      trends.set(kind,{value,until:now()+45000});
      return value;
    }
  }
  const access=createAccess({database,now});
  let library, loading;
  const getLibrary=async()=>{
    if(!library) {
      loading??=load().then(({zapRecords,resolveStreams})=>{
        const rows=zapRecords();
        return {resolveStreams,byId:new Map(rows.map(x=>[x.id,x.entry]))};
      }).finally(()=>{loading=null});
      library=await loading;
    }
    return library;
  };
  const buckets=new Map(), pendingStreams=new Map();
  function rate(tag,max) {
    let slot=buckets.get(tag);
    if(!slot || slot.end<=now()) {
      if(buckets.size>2048) for(const [key,s] of buckets) if(s.end<=now())buckets.delete(key);
      if(buckets.size>2048) throw error(429,'slow');
      buckets.set(tag,slot={count:0,end:now()+60000});
    }
    if (++slot.count>max) throw error(429,'slow');
  }
  async function route(req,res) {
    const url=new URL(req.url,origin), path=url.pathname;
    const method=req.method;
    const json=(data,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    if(req.headers.host!==canonical.host || url.origin!==origin) return json({error:'host'},421);
    if(path==='/api/health' && method==='GET') return json({service:'zap',version:6,omega:!!omega,catalogue:"omega"});
    const asset=assets.get(path==='/'?'/index.html':path);
    if(asset && (method==='GET'||method==='HEAD')) {
      res.setHeader('Content-Type',asset.type+'; charset=utf-8');
      res.setHeader('Content-Length',asset.bytes.length);
      res.end(method==='HEAD'?undefined:asset.bytes);return;
    }
    if(!path.startsWith('/api/')) return json({error:'missing'},404);
    if(path==='/api/trends'&&method==='GET'){
      if([...url.searchParams.keys()].some(k=>k!=='kind'))throw error(400,'selection');
      return json(await discover(url.searchParams.get('kind')));
    }
    const sid=read(req,session);
    if(method==='POST') {
      if(req.headers.origin!==origin) throw error(403,'origin');
      const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim().slice(0,80);
      rate('post:'+ip,180);
      const input=await body(req);
      if(path==='/api/logout'){
        access.logout(sid);
        res.setHeader('Set-Cookie',[cookie(session,'',0),cookie(pairing,'',0)]);
        return json({ok:true});
      }
      if(path==='/api/pair') {
        rate('pair:'+ip,12);
        const p=access.pair();
        if(p.error) throw error(429,p.error);
        res.setHeader('Set-Cookie',cookie(pairing,p.secret,600));
        return json({code:p.code,expiresIn:600});
      }
      if(path==='/api/link' || path==='/api/claim') {
        const tv=path==='/api/claim';
        if(tv && (typeof input.code!=='string'||!/^\d{8}$/.test(input.code)))throw error(400,'code');
        if(!tv)rate('link:'+ip,24);
        const result=access.exchange(tv?{code:input.code,proof:read(req,pairing),old:sid}:{token:input.token,old:sid});
        if(result.pending)return json({pending:true},202);
        if(result.error)return json({error:result.error},result.error==='limit'?409:403);
        res.setHeader('Set-Cookie',[cookie(session,result.secret,604800),cookie(pairing,'',0)]);
        return json({ok:true});
      }
      throw error(404,'missing');
    }
    if(method!=='GET')throw error(405,'method');
    const device=access.check(sid);
    if(!device) throw error(401,'login');
    if(path==='/api/session')return json({ok:true});
    if(path==='/api/catalogue')return json({source:'omega',omega:true});
    if(omega&&path.startsWith('/api/omega/')){
      rate('omega:'+device.account,40);
      const kind=url.searchParams.get('kind'),id=url.searchParams.get('id');
      let result;
      if(path==='/api/omega/search'){
        result=await omega.search(kind,url.searchParams.get('q')||'');
      }else if(path==='/api/omega/detail'){
        const data=await omega.detail(kind,id);
        let localId=null;
        if(kind==='movie'&&access.check(sid)){
          const {byId}=await getLibrary();
          localId=await omega.edition(data,byId).catch(()=>null);
        }
        result={...data,localId};
      }else if(path==='/api/omega/episodes'){
        result=await omega.episodes(id);
      }else throw error(404,'missing');
      if(!access.check(sid))throw error(401,'login');
      return json(result);
    }
    const m=/^\/api\/play\/(\d{1,4})$/.exec(path);
    if(!m) throw error(404,'missing');
    rate('watch:'+device.account,40);
    const {byId,resolveStreams}=await getLibrary(), entry=byId.get(m[1]);
    if(!entry?.archive?.name?.endsWith('.mp4'))throw error(404,'missing');
    const match=await omega.edition({kind:'movie',title:entry.title,year:Number(entry.year)},byId);
    if(match!==m[1])throw error(404,'missing');
    if(!access.check(sid))throw error(401,'login');
    if(!pendingStreams.has(entry)){
      if(pendingStreams.size>=6)throw error(429,'busy');
      const work=resolveStreams(entry,AbortSignal.timeout(26000)).finally(()=>pendingStreams.delete(entry));
      pendingStreams.set(entry,work);
    }
    const expected='https://archive.org/download/'+encodeURIComponent(entry.archive.id)+'/'+encodeURIComponent(entry.archive.name);
    const streams=(await pendingStreams.get(entry)).filter(u=>allowed(u)&&u===expected);
    if(!access.check(sid))throw error(401,'login');
    if(!streams.length) throw error(503,'unavailable');
    return json({streams});
  }
  const server=createServer({headersTimeout:10000,requestTimeout:15000,keepAliveTimeout:5000,maxHeaderSize:8192},(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Security-Policy',policy);
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Strict-Transport-Security','max-age=31536000');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    route(req,res).catch(e=>{
      if(res.destroyed || res.headersSent) return;
      res.writeHead(e.status || 503,{'Content-Type':'application/json'});
      res.end(JSON.stringify({error:e.status ? e.code : 'unavailable'}));
    });
  });
  server.maxConnections=64;
  server.on('close',()=>access.close());
  return {server,access};
}
