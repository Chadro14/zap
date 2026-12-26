// Only the fixed catalogue operations listed below can reach OmegaTech.
// A search hit or embed URL cannot create a new playable edition.
const base='https://api.omegatech.app';
const movies='/api/movie/TMDB', anime='/api/Anime/Crunchyroll';
const clean=(s,n=170)=>typeof s==='string'?s.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n):'';
const number=n=>Number.isSafeInteger(n)&&n>0?n:0;
const year=s=>/^(?:18|19|20)\d\d$/.test(String(s))?Number(s):null;
const key=s=>String(s).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const cr=id=>typeof id==='string'&&/^[A-Z0-9]{6,24}$/.test(id);
const media=id=>/^[1-9]\d{0,9}$/.test(id);
const checkKind=k=>['movie','tv','anime'].includes(k);
const fail=(status=502,code='omega_unavailable')=>{throw Object.assign(Error(code),{status,code})};
const invalid=()=>fail(400,'selection');
function array(value,limit=120){
  if(!Array.isArray(value))fail();
  return value.slice(0,limit);
}
function poster(url){
  return typeof url==='string'&&/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d{2,4}|original)\/[a-zA-Z0-9_-]{1,90}\.(jpg|png|webp)$/.test(url)?url:'';
}
function artwork(value){
  if(typeof value!=='string'||value.length>520)return '';
  try{
    const u=new URL(value);
    if(u.username||u.password||u.hash)return '';
    if(u.origin==='https://firebasestorage.googleapis.com'&&u.pathname.startsWith('/v0/b/anitrendz-prod.appspot.com/o/choices%2F')){
      u.search='?alt=media';
      return u.href;
    }
    if(u.origin==='https://uqzgjynwptugfybzuaiv.supabase.co'&&u.pathname.startsWith('/storage/v1/object/public/images/anime_large/'))return u.origin+u.pathname;
  }catch{}
  return '';
}
function movieInfo(row){
  if(!row||!media(row.id)||!['movie','tv'].includes(row.type)||!clean(row.title))return null;
  return {id:String(row.id),kind:row.type,title:clean(row.title),year:year(row.year),poster:poster(row.poster),
    ...(poster(row.backdrop)?{backdrop:poster(row.backdrop)}:{})};
}
function animeInfo(row){
  if(!row||!cr(row.crId)||!clean(row.title))return null;
  return {id:row.crId,kind:'anime',title:clean(row.title)};
}
function unique(rows){
  return [...new Map(rows.filter(Boolean).map(x=>[x.id,x])).values()];
}
function seasonTitle(row){
  const label=clean(row.title);
  if(row.id==='GS00371934JAJP'&&/EPISODE NAGI/i.test(label))return 'Film · Episode Nagi';
  const m=/^Season\s+(\d+)$/i.exec(label);
  return m?'Saison '+m[1]:label||'Saison '+row.season_number;
}
async function readJson(r){
  if(r.status===429){await r.body?.cancel();fail(429,'slow')}
  if(!r.ok||!r.body||!/^application\/json\b/i.test(r.headers.get('content-type')||'')){
    await r.body?.cancel();fail();
  }
  let size=0;
  const chunks=[];
  for await(const part of r.body){
    if((size+=part.length)>1024*1024)fail();
    chunks.push(part);
  }
  const doc=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(doc?.success!==true||doc.statusCode!==200)fail();
  return doc;
}
export function createOmega({request=fetch,now=Date.now}={}){
  const cache=new Map(),pending=new Map();
  let retryAt=0;
  async function lookup(path,params,normalize){
    const url=new URL(path,base);
    url.search=new URLSearchParams(params).toString();
    const k=url.href,hit=cache.get(k);
    if(hit&&hit.until>now())return hit.data;
    if(pending.has(k))return pending.get(k);
    if(now()<retryAt||pending.size>=3)fail(429,'slow');
    const job=(async()=>{
      try{
        const response=await request(url,{method:'GET',headers:{accept:'application/json'},redirect:'error',
          credentials:'omit',signal:AbortSignal.timeout(14000)});
        const data=normalize(await readJson(response));
        if(cache.size>=45)cache.delete(cache.keys().next().value);
        cache.set(k,{data,until:now()+300000});
        return data;
      }catch(error){
        if(error.status===429){retryAt=now()+30000;fail(429,'slow')}
        fail();
      }
    })().finally(()=>pending.delete(k));
    pending.set(k,job);
    return job;
  }
  async function search(kind,term=''){
    if(!checkKind(kind)||typeof term!=='string'||term.length>96)invalid();
    const q=clean(term,96).replace(/\s+/g,' ');
    if(q&&q.length<2)invalid();
    if(kind==='anime'){
      if(!q){
        return lookup('/api/Anime/Anitrenz',{category:'anime',limit:'12'},doc=>{
          const chart=array(doc.charts).find(t=>t.category==='anime');
          const suggestions=array(chart?.entries,12).map(r=>clean(r.name,96)).filter(Boolean);
          return {suggestions,charts:array(chart.entries,12).map(r=>({title:clean(r.name,96),poster:artwork(r.image),kind:'anime'})).filter(x=>x.title)};
        });
      }
      return lookup(anime,{action:'search',q},doc=>({
        items:unique(array(doc.data?.results).filter(x=>x?.type==='series').map(animeInfo))
      }));
    }
    // The gateway returns movies AND TV series even with type=movie.
    return lookup(movies,q?{action:'search',query:q,type:kind}:{action:'trending',type:kind},doc=>({
      items:unique(array(doc.data?.results).filter(row=>row?.type===kind).map(movieInfo))
    }));
  }
  async function detail(kind,id){
    if(!checkKind(kind))invalid();
    if(kind==='anime'){
      if(!cr(id))invalid();
      return lookup(anime,{action:'detail',crSeriesId:id},doc=>{
        const title=animeInfo(doc.data);
        if(title?.id!==id)fail();
        const seasons=unique(array(doc.data.seasons).filter(row=>cr(row?.id)).map(row=>({
          id:row.id,label:seasonTitle(row),count:number(row.episode_count)
        })));
        return {...title,seasons};
      });
    }
    if(!media(id))invalid();
    return lookup(movies,{action:'detail',id,type:kind},doc=>{
      const d=doc.data?.details,title=movieInfo(d);
      if(title?.id!==id||title.kind!==kind)fail();
      const seasons=kind==='tv'?array(d.seasons).filter(r=>number(r?.season_number)).map(r=>({
        label:'Saison '+r.season_number,count:number(r.episode_count)
      })):[];
      return {...title,minutes:number(d.runtime),seasons};
    });
  }
  async function episodes(id){
    if(!cr(id))invalid();
    return lookup(anime,{action:'episodes',crSeasonId:id},doc=>{
      if(doc.data?.crSeasonId!==id)fail();
      const items=unique(array(doc.data.episodes,1500).filter(v=>cr(v?.id)&&number(v.episode_number)).map(v=>({
        id:v.id,number:v.episode_number,title:clean(v.title),minutes:Math.round(number(v.duration_ms)/60000),
        premium:typeof v.is_premium==='boolean'?v.is_premium:null
      })));
      return {items:items.sort((a,b)=>a.number-b.number)};
    });
  }
  async function edition(title,byId){
    if(title.kind!=='movie'||!title.year||!key(title.title))return null;
    const entries=[...byId].filter(([,e])=>e.archive?.name&&Number(e.year)===title.year&&key(e.title)===key(title.title));
    if(entries.length!==1)return null;
    const [localId,{archive:a}]=entries[0];
    if(!/^[\w.-]+$/.test(a.id)||!a.name.endsWith('.mp4'))return null;
    const agreed=await lookup('/api/movie/archive-detail',{id:a.id},doc=>{
      const expected='https://archive.org/download/'+encodeURIComponent(a.id)+'/'+encodeURIComponent(a.name);
      return doc.id===a.id&&array(doc.sources).some(v=>v.file===a.name&&v.size_bytes===a.size&&v.url===expected);
    });
    // Only return the existing ZAP number. Sayuri still checks the licence,
    // edition, digest, file size and access restrictions at playback time.
    return agreed?localId:null;
  }
  return {search,detail,episodes,edition};
}
