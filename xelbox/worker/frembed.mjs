// External catalogue and validated player paths. A language tag is never a verified edition or a playback grant.
// Deliberately pin the host. Do not follow provider links, redirects or domain discovery.
const origin='https://frembed.blog';
const perPage=12;
const pageLimit=100;
const maxBytes=1024*1024;
const languages=new Map([
  ['vf','VF'],['french','VF'],['truefrench','VF'],['vff','VF'],['vfq','VF Québec'],
  ['vostfr','VOSTFR'],['vo','VO'],['multi','Multi']
]);
function versions(raw){
  if(typeof raw!=='string')return [];
  const key=raw.trim().toLowerCase();
  if(['vf_vostfr','vostfr_vf','vf/vostfr','vf + vostfr'].includes(key))return ['VF','VOSTFR'];
  return languages.has(key)?[languages.get(key)]:[];
}
function formatOf(kind,format){
  if(kind==='anime'&&['movie','tv'].includes(format))return format;
  if(['movie','tv'].includes(kind)&&format===undefined)return kind;
  throw error(400,'selection');
}
export function privatePreview(env){
  return env.VERCEL_ENV==='preview'&&env.XELBOX_FREMBED==='1';
}
const error=(status=502,code='frembed_unavailable')=>Object.assign(new Error(code),{status,code});
const digits=n=>(typeof n==='string'||Number.isSafeInteger(n))&&/^[1-9]\d{0,9}$/.test(String(n));
function episodePart(value){
  return (typeof value==='string'||Number.isSafeInteger(value))&&/^\d{1,5}$/.test(String(value))?Number(value):null;
}
function cleanTitle(value){
  return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,170):'';
}
function poster(value){
  return typeof value==='string'&&/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d{2,4}|original)\/[\w-]{1,90}\.(?:jpg|png|webp)$/.test(value)?value:'';
}
function playerPath(kind,id,season,episode){
  return kind==='movie'?'/embed/movie/'+id:'/embed/serie/'+id+'?sa='+season+'&epi='+episode;
}
function group(rows,kind,id,anime=false){
  const titles=new Map();
  for(const row of rows){
    if(!digits(row?.tmdb))continue;
    const key=String(row.tmdb),title=cleanTitle(row.title);
    if(!title||id&&id!==key)continue;
    if(anime&&row.type!==undefined&&row.type!==kind)continue;
    const season=episodePart(row.sa),episode=episodePart(row.epi);
    // An anime list represents a whole season. Only the detail supplies real episode numbers.
    const summary=anime&&!id&&kind==='tv'&&row.epi==null;
    if(kind==='tv'&&!summary&&(season===null||!episode))continue;
    const editions=versions(row.version);
    const path=playerPath(kind,key,season,episode);
    // Never return the provider's URL. Only accept its exact expected ID / episode.
    const hasPlayer=!summary&&row.link===origin+path;
    let entry=titles.get(key);
    if(!entry){
      const year=digits(row.year)&&/^(?:18|19|20)\d\d$/.test(String(row.year))?Number(row.year):null;
      entry={kind,id:key,title,year,poster:poster(row.poster),languages:[],hasPlayer:false,episodes:new Map()};
      titles.set(key,entry);
    }
    if(hasPlayer){
      for(const lang of editions)if(!entry.languages.includes(lang))entry.languages.push(lang);
    }
    if(summary)continue;
    if(kind==='movie'&&hasPlayer)entry.hasPlayer=true;
    if(kind==='tv'){
      const k=season+'-'+episode;
      if(!entry.episodes.has(k))entry.episodes.set(k,{season,episode,languages:[],hasPlayer:false});
      const target=entry.episodes.get(k);
      if(hasPlayer)target.hasPlayer=true;
      if(hasPlayer)for(const lang of editions)if(!target.languages.includes(lang))target.languages.push(lang);
    }
  }
  return Array.from(titles.values(),entry=>({
    ...entry,episodes:[...entry.episodes.values()].sort((a,b)=>a.season-b.season||a.episode-b.episode)
  }));
}
async function read(response,animeDetail=false){
  if(response.status!==200||!response.body||
    !/^application\/json\s*(?:;|$)/i.test(response.headers.get('content-type')||'')||
    Number(response.headers.get('content-length'))>maxBytes){
    await response.body?.cancel();
    if(response.status===429)throw error(429,'slow');
    throw error();
  }
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    if((size+=chunk.byteLength)>maxBytes)throw error();
    chunks.push(chunk);
  }
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(data?.status!==200)throw error();
  if(animeDetail&&data.result?.type==='movie')return {type:'movie',items:[data.result]};
  if(!Array.isArray(data.result?.items))throw error();
  return data.result;
}

export function createFrembed({request=fetch,now=Date.now}={}){
  const cache=new Map(),pending=new Map();
  let retryAt=0;
  async function catalogue(kind,{page,id,format}={}){
    const media=formatOf(kind,format), anime=kind==='anime';
    if(id!==undefined?(typeof id!=='string'||!digits(id)||page!==undefined):
      (!Number.isInteger(page)||page<1||page>pageLimit))throw error(400,'selection');
    const path=anime?'anime':kind==='movie'?'movies':'tv';
    const url=new URL('/api/public/v1/'+path+(id?'/'+id:''),origin);
    if(!id)url.search=new URLSearchParams({...(anime?{type:media}:{}),order:'latest',limit:perPage,page}).toString();
    const key=media+':'+url.href,hit=cache.get(key);
    if(hit&&hit.until>now())return hit.data;
    if(pending.has(key))return pending.get(key);
    if(now()<retryAt||pending.size>=3)throw error(429,'slow');
    const job=(async()=>{
      try{
        const r=await request(url,{method:'GET',headers:{accept:'application/json'},
          credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
        if(id&&r.status===404){
          await r.body?.cancel();
          return {items:[],more:false};
        }
        const result=await read(r,anime&&!!id);
        if(anime&&id&&result.type!==media)return {items:[],more:false};
        if(!id&&(result.page!==page||!Number.isSafeInteger(result.totalPages)||
          result.totalPages<0||result.items.length>perPage))throw error();
        const items=group(result.items,media,id,anime);
        if(result.items.length&&!items.length)throw error();
        const data={items,more:!id&&page<pageLimit&&page<result.totalPages};
        if(cache.size>=32)cache.delete(cache.keys().next().value);
        cache.set(key,{data,until:now()+(id?120000:300000)});
        return data;
      }catch(e){
        if(e.status===429){retryAt=now()+30000;throw error(429,'slow')}
        throw error();
      }
    })().finally(()=>pending.delete(key));
    pending.set(key,job);
    return job;
  }
  async function player(kind,id,season,episode,version,format){
    const media=formatOf(kind,format);
    if(typeof id!=='string'||!digits(id)||
      (version!==undefined&&!['VF','VOSTFR'].includes(version)))throw error(400,'selection');
    if(media==='movie'?(season!==null||episode!==null):
      (!/^(0|[1-9]\d{0,4})$/.test(season)||!/^[1-9]\d{0,4}$/.test(episode)))throw error(400,'selection');
    const [entry]=(await catalogue(kind,{id,format})).items;
    const selected=media==='movie'?entry:
      entry?.episodes.find(e=>e.season===Number(season)&&e.episode===Number(episode));
    if(!selected?.hasPlayer||version&&!selected.languages.includes(version))throw error(404,'unavailable');
    // The free player only accepts title/episode coordinates. The viewer confirms
    // the version and host inside Frembed. Do not manufacture unsupported parameters.
    return {path:playerPath(media,id,season,episode)};
  }
  return {catalogue,player};
}
