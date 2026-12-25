import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

// The partner profile lives beside sessions.sqlite. No guessed upstream route
// or API key is bundled with the site. Only normalized metadata crosses to ZAP.
const scopes = ['catalogue','episodes','player'];
const modes = ['film','anime'];
const languages = ['VF','VOSTFR'];
const code = /^[\w-]{1,88}$/;
const fail=(status=502,name='partner_unavailable')=>{throw Object.assign(new Error(name),{status,code:name})};
const integer=(n,min=1,max=100000)=>['number','string'].includes(typeof n)&&/^\d{1,6}$/.test(n)&&+n>=min&&+n<=max;
function field(row,path) {
  if(path==='')return row;
  if(!path)return undefined;
  for(const key of path.split('.')){
    if(!row||!Object.hasOwn(row,key))return undefined;
    row=row[key];
  }
  return row;
}
function originOf(value){
  const u=new URL(value);
  if(u.protocol!=='https:'||u.origin!==value||u.port||!/(^|\.)heiwastream\.fr$/.test(u.hostname))fail();
  return u.origin;
}
async function boundedJSON(response){
  if(response.status===429)fail(429,'slow');
  if(!response.ok||!response.body||!/^application\/(?:[\w.+-]+\+)?json\b/i.test(response.headers.get('content-type')||''))fail();
  const buffers=[];
  let size=0;
  for await (const part of response.body){
    size+=part.length;
    if(size>1536*1024)fail();
    buffers.push(part);
  }
  return JSON.parse(Buffer.concat(buffers).toString());
}
export function fromDisk(directory){
  const profile=JSON.parse(readFileSync(join(directory,'heiwastream.json'),'utf8'));
  const key=(process.env.HEIWASTREAM_API_KEY||readFileSync(join(directory,'heiwastream.key'),'utf8')).trim();
  return createHeiwa(profile,key);
}
export function loadHeiwa(database){
  if(!database||database===':memory:')return null;
  try{return fromDisk(dirname(database))}
  catch(e){
    if(e.code!=='ENOENT')console.warn('ZAP · Configuration partenaire invalide, catalogue désactivé.');
    return null;
  }
}
export function createHeiwa(p,key,{request=fetch,now=Date.now}={}){
  if(!p||typeof key!=='string'||!key||key.length>2048||/[^\x21-\x7e]/.test(key))fail();
  const api=originOf(p.apiOrigin),frameOrigin=originOf(p.frameOrigin);
  if(!/^(?:authorization|(?:x-)?[a-z0-9-]*(?:key|token))$/i.test(p.header)||!['','Bearer '].includes(p.prefix))fail();
  for(const scope of (p.search?[...scopes,'search']:scopes)){
    const spec=p[scope];
    if(typeof spec?.path!=='string'||!/^\/(?!\/)/.test(spec.path)||!spec.fields||spec.path.includes('{q}')||/[?#]/.test(spec.path))fail();
  }
  if(!p.catalogue.fields.id||!p.catalogue.fields.title||!p.catalogue.fields.languages||
     !p.catalogue.fields.type||!p.episodes.fields.languages||!p.player.fields.url||
     !p.episodes.fields.season||!p.episodes.fields.episode)fail();
  const cache=new Map(),active=new Map();
  let inflight=0;
  function clean(value,max=190){
    return typeof value==='string'&&!value.includes(key)&&!value.includes(encodeURIComponent(key))
      ?value.trim().slice(0,max):'';
  }
  function include(params,token){
    if(!Object.hasOwn(params,token))fail();
    return params[token];
  }
  async function call(scope,params){
    if(inflight>=4)fail(503,'busy');
    ++inflight;
    try{
      const spec=p[scope];
      const path=spec.path.replace(/\{(\w+)\}/g,(_,token)=>encodeURIComponent(include(params,token)));
      const url=new URL(path,api);
      if(url.origin!==api||url.username||url.password||url.hash||url.search)fail();
      for(const [name,raw] of Object.entries(spec.query||{})){
        const value=String(raw).replace(/\{(\w+)\}/g,(_,token)=>include(params,token));
        if(value!=='')url.searchParams.set(name,value);
      }
      const res=await request(url,{headers:{Accept:'application/json',[p.header]:p.prefix+key},
        redirect:'error',signal:AbortSignal.timeout(10000)});
      return await boundedJSON(res);
    }catch(e){if(e.code==='slow')fail(429,'slow');fail()}
    finally{--inflight}
  }
  // Only cache normalized pages, never a signed frame URL or raw API response.
  async function cached(cacheKey,load){
    const item=cache.get(cacheKey);
    if(item&&item.until>now())return item.data;
    if(active.has(cacheKey))return active.get(cacheKey);
    const work=load().then(data=>{
      if(cache.size>=24)cache.delete(cache.keys().next().value);
      cache.set(cacheKey,{until:now()+120000,data});
      return data;
    }).finally(()=>active.delete(cacheKey));
    active.set(cacheKey,work);
    return work;
  }
  function readLanguages(x){
    const codes=(Array.isArray(x)?x:[x]).flatMap(v=>String(v).toUpperCase().split(/[\s,|/+;]+/));
    return languages.filter(lang=>codes.includes(String(p.language?.[lang]||lang).toUpperCase()));
  }
  function cover(raw){
    try{
      const u=new URL(clean(raw,512));
      if(u.origin==='https://image.tmdb.org'&&/^\/t\/p\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:jpg|png|webp)$/.test(u.pathname)){
        return u.origin+u.pathname;
      }
    }catch{}
    return '';
  }
  function rows(data,f){
    const r=field(data,f.items);
    if(!Array.isArray(r))fail();
    return r;
  }
  function args(type,id,lang='',season='',episode=''){
    if(!modes.includes(type)||typeof id!=='string'||!code.test(id)||!clean(id))fail(400,'selection');
    return {type:p.type?.[type]||type,id,lang:p.language?.[lang]||lang,season,episode};
  }
  function catalogue({q='',page=1,type='',lang=''}={}){
    if(!integer(page)||typeof q!=='string'||q.length>100||(lang&&!languages.includes(lang))||(type&&!modes.includes(type)))fail(400,'query');
    const params={q:q.trim(),page:+page,type:p.type?.[type]||type,lang:p.language?.[lang]||lang};
    return cached(JSON.stringify(params),async()=>{
      const scope=params.q&&p.search?'search':'catalogue';
      const d=await call(scope,params),f=p[scope].fields,all=rows(d,f);
      if(all.length>120)fail();
      const items=[],seen=new Set();
      for(const r of all){
        const kind=modes.find(k=>(p.type?.[k]||k)===field(r,f.type));
        const rawId=field(r,f.id),id=clean(String(rawId??''),100),title=clean(field(r,f.title));
        const langs=readLanguages(field(r,f.languages));
        if(!kind||!title||!code.test(id)||!langs.length||seen.has(kind+':'+id))continue;
        if((type&&type!==kind)||(lang&&!langs.includes(lang)))continue;
        const year=field(r,f.year);
        seen.add(kind+':'+id);
        items.push({id,title,type:kind,languages:langs,poster:cover(field(r,f.poster)),year:integer(year,1800,2200)?+year:null});
      }
      const count=field(d,f.pages),next=field(d,f.next);
      if(!integer(count,0)&&typeof next!=='boolean')fail();
      return {items,page:+page,more:typeof next==='boolean'?next:page<+count};
    });
  }
  function episodes(id){
    const params=args('anime',id);
    return cached('episodes:'+id,async()=>{
      const d=await call('episodes',params),f=p.episodes.fields;
      const result=new Map();
      for(const row of rows(d,f)){
        const season=field(row,f.season),episode=field(row,f.episode);
        if(season==null||season===''||!integer(season,0,999)||!integer(episode))continue;
        const k=Number(season)+'/'+Number(episode);
        const langs=readLanguages(field(row,f.languages));
        if(!langs.length)continue;
        const combined=new Set([...(result.get(k)?.languages||[]),...langs]);
        result.set(k,{season:+season,episode:+episode,languages:[...combined]});
        if(result.size>5000)fail();
      }
      return {items:[...result.values()].sort((a,b)=>a.season-b.season||a.episode-b.episode)};
    });
  }
  async function player({type,id,lang,season='',episode=''}){
    if(!languages.includes(lang))fail(400,'selection');
    const params=args(type,id,lang,season,episode);
    if(type==='anime'){
      if(season===''||!integer(season,0,999)||!integer(episode))fail(400,'selection');
      const available=await episodes(id);
      if(!available.items.some(v=>v.season===+season&&v.episode===+episode&&v.languages.includes(lang)))fail(404,'edition');
    }else if(season!==''||episode!=='')fail(400,'selection');
    const d=await call('player',params);
    const raw=field(d,p.player.fields.url);
    if(!raw||clean(raw,4096)!==raw)fail(404,'edition');
    let u;
    try{u=new URL(raw)}catch{fail()}
    let decoded;
    try{decoded=decodeURIComponent(u.href)}catch{fail()}
    if(u.origin!==frameOrigin||u.username||u.password||u.hash||decoded.includes(key)||
       /\.(m3u8|mp4|mpd|mkv|webm)$/i.test(u.pathname))fail();
    return {url:u.href};
  }
  return {catalogue,episodes,player,frameOrigin};
}
