import {createFrembed,privatePreview} from './frembed.mjs';

// Public references only. The embedded player can switch languages, hosts and
// episodes, so a grant must cover the whole film or the complete series.
// Store evidence separately. No catalogue entry or successful stream grants access.
const approvals=[];

function valid(row,now){
  return row?.completePlayer===true&&['movie','tv'].includes(row.kind)&&
    typeof row.id==='string'&&/^[1-9]\d{0,9}$/.test(row.id)&&
    typeof row.reference==='string'&&row.reference.trim()!==''&&
    Array.isArray(row.countries)&&row.countries.length>0&&
    row.countries.every(c=>typeof c==='string'&&/^[A-Z]{2}$/.test(c))&&
    Number.isSafeInteger(row.expires)&&now<row.expires;
}
function production(env){
  return env.VERCEL_ENV==='production'&&env.XELBOX_FREMBED!=='0';
}
export function allowFrames(env,rows=approvals,now=Date.now()){
  return privatePreview(env)||production(env)&&rows.some(row=>valid(row,now));
}

// Filter after the shared catalogue cache. Never cache a viewer's permission.
export function configureFrembed(env,{source=createFrembed(),rows=approvals,now=Date.now}={}){
  if(privatePreview(env))return source;
  if(!production(env))return undefined;
  const approved=(kind,id,country)=>typeof country==='string'&&/^[A-Z]{2}$/.test(country)&&
    rows.some(row=>valid(row,now())&&row.kind===kind&&row.id===id&&row.countries.includes(country));
  const unavailable=()=>Object.assign(new Error('unavailable'),{status:404,code:'unavailable'});
  return {
    async catalogue(kind,opts,country){
      const data=await source.catalogue(kind,opts);
      return {...data,items:data.items.map(item=>approved(item.kind,item.id,country)?item:{
        ...item,hasPlayer:false,episodes:item.episodes.map(ep=>({...ep,hasPlayer:false}))
      })};
    },
    async player(kind,id,season,episode,version,format,country){
      const media=kind==='anime'?format:kind;
      if(!approved(media,id,country))throw unavailable();
      const result=await source.player(kind,id,season,episode,version,format);
      if(!approved(media,id,country))throw unavailable();
      return result;
    }
  };
}
