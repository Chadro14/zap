import {createAccess} from './access.mjs';
import {createOmega} from './omega.mjs';
import {createLibrary} from './editions.mjs';
import {localize} from './tmdb.mjs';
import {stop} from './store.mjs';
import trends from '../trends.json' with {type:'json'};

const authOps=['session','register','login','logout','pair','approve','claim'];
const catalogOps=['trends','search','detail','episodes','play','availability','frembed','frembedPlayer'];
const kinds=['movie','tv','anime'];
async function parse(req,url){
  if(req.method!=='POST')stop(405,'method');
  if(req.headers.get('origin')!==url.origin||!['same-origin',null].includes(req.headers.get('sec-fetch-site')))stop(403,'origin');
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))stop(415,'format');
  if(!req.body)stop(400,'format');
  let buffer='';
  for await(const part of req.body){
    if(buffer.length+part.length>2048)stop(413,'size');
    buffer+=Buffer.from(part).toString('latin1');
  }
  let obj;
  try{obj=JSON.parse(Buffer.from(buffer,'latin1').toString('utf8'))}catch{stop(400,'format')}
  if(!obj||Array.isArray(obj)||typeof obj!=='object')stop(400,'format');
  return obj;
}
function response(body,status=200,cookies=[]){
  const headers=new Headers({'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'});
  for(const cookie of cookies)headers.append('set-cookie',cookie);
  return Response.json(body,{status,headers});
}
export function createXelbox({store,now=Date.now,omega=createOmega(),library=createLibrary(),frembed,tmdb,local=false}={}){
  const access=store&&createAccess(store,now);
  const throttle=new Map();
  return async function handle(req){
    try{
      const url=new URL(req.url),op=url.searchParams.get('op');
      if(url.protocol!=='https:'&&!(local&&url.hostname==='localhost'))stop(403,'origin');
      if(!authOps.includes(op)&&!catalogOps.includes(op))stop(404,'unknown');
      const post=authOps.includes(op)&&op!=='session';
      const data=post?await parse(req,url):{};
      if(!post&&req.method!=='GET')stop(405,'method');
      const ip=(req.headers.get('x-vercel-forwarded-for')||'local').split(',')[0].trim().slice(0,60);
      const minute=Math.floor(now()/60000);
      const bucket=throttle.get(ip);
      if(bucket?.minute===minute){
        if(++bucket.hits>100)stop(429,'slow');
      }else{
        if(throttle.size>=2000)throttle.delete(throttle.keys().next().value);
        throttle.set(ip,{hits:1,minute});
      }
      const params=url.searchParams,kind=params.get('kind'),id=params.get('id');
      if(op==='trends'){
        if(!kinds.includes(kind)||[...params.keys()].some(k=>!['op','kind'].includes(k)))stop(400,'selection');
        try{
          const latest=await omega.search(kind);
          const items=latest.items||latest.charts;
          if(items?.length)return response({items});
        }catch{}
        return response({items:trends[kind],stored:true});
      }
      if(!access)stop(503,'storage');
      if(authOps.includes(op)){
        const result=await access.action(op,req,data,ip);
        return response(result.body,200,result.cookies);
      }
      await access.session(req);
      let result;
      if(op==='search'){
        const q=params.get('q')||'';
        if(!q.trim())stop(400,'selection');
        result=await omega.search(kind,q,Number(params.get('page')||1));
      }else if(op==='availability'){
        result={items:await library.list(),frembed:!!frembed};
      }else if(op==='frembed'||op==='frembedPlayer'){
        if(!frembed)stop(404,'unknown');
        const country=req.headers.get('x-vercel-ip-country');
        const format=kind==='anime'?params.get('format'):undefined;
        const media=kind==='anime'?format:kind;
        const keys=['op','kind'];
        if(kind==='anime')keys.push('format');
        if(op==='frembed')keys.push(params.has('id')?'id':'page');
        else{
          keys.push('id');
          if(media==='tv')keys.push('season','episode');
          if(params.has('version'))keys.push('version');
        }
        if(params.size!==keys.length||!keys.every(k=>params.getAll(k).length===1))stop(400,'selection');
        if(op==='frembed'){
          const page=params.get('page');
          if(params.has('page')&&!/^[1-9]\d{0,2}$/.test(page))stop(400,'selection');
          result=await frembed.catalogue(kind,params.has('id')?{id,format}:{page:Number(page),format},country);
        }else{
          result=await frembed.player(kind,id,params.get('season'),params.get('episode'),
            params.get('version')??undefined,format,country);
        }
      }else if(op==='episodes'){
        const episodes=await omega.episodes(id);
        result={items:await Promise.all(episodes.items.map(async e=>{
          const found=await library.check('episode:'+e.id);
          return {...e,version:found?.version||null};
        }))};
      }else if(op==='detail'){
        const item=await localize(await omega.detail(kind,id),tmdb);
        const found=await library.check(kind+':'+id);
        result={...item,version:found?.version||null};
      }else if(op==='play'){
        if(![...kinds,'episode'].includes(kind)||!/^[A-Z0-9]{1,24}$/.test(id||''))stop(400,'selection');
        const found=await library.check(kind+':'+id);
        if(!found)stop(404,'unavailable');
        result=found;
      }
      await access.session(req);
      return response(result);
    }catch(err){
      if(['login','credentials','devices','pairing','taken','slow','method','unknown','origin','selection',
        'format','size','conflict','storage','frembed_unavailable','omega_unavailable','unavailable'].includes(err.code)&&
        Number.isInteger(err.status)&&err.status>=400&&err.status<600)return response({error:err.code},err.status);
      return response({error:'storage'},503);
    }
  };
}
