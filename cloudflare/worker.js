// Keep the official URL. Only the ZAP service receives requests from this Worker.
const site='https://zap-rdc.altessemwamboko.workers.dev';
const upstream='https://zap-rdc.apps.bot-hosting.cloud';
const files=['/','/index.html','/style.css','/zap.js','/omega.js','/lecteur.js','/cinema.svg','/tmdb.svg'];
const reads=['/api/health','/api/trends','/api/session','/api/catalogue','/api/omega/search','/api/omega/detail','/api/omega/episodes'];
const writes=['/api/link','/api/logout','/api/pair','/api/claim'];
export default {
  async fetch(request){
    const url=new URL(request.url),p=url.pathname,method=request.method;
    const reject=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
    if(url.origin!==site)return reject(421);
    const post=method==='POST';
    if(post){
      if(!writes.includes(p)||request.headers.get('origin')!==site)return reject(403);
    }else if(!['GET','HEAD'].includes(method)||!(files.includes(p)||reads.includes(p)||/^\/api\/play\/\d{1,4}$/.test(p)))return reject(410);
    const headers=new Headers();
    if(post){
      headers.set('Origin',upstream);
      headers.set('Content-Type',request.headers.get('Content-Type')||'');
    }
    if(p.startsWith('/api/')){
      const cookies=(request.headers.get('Cookie')||'').split(/;\s*/).filter(c=>/^__Host-zap(?:-device)?=[A-Za-z0-9_-]+$/.test(c));
      if(cookies.length)headers.set('Cookie',cookies.join('; '));
    }
    const response=await fetch(upstream+p+url.search,{method,headers,body:post?request.body:null,redirect:'manual',cf:{cacheEverything:false,cacheTtl:0}});
    if(response.status>=300&&response.status<400)return reject(502);
    return response;
  }
};
