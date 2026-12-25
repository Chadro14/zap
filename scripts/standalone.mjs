// Génération autonome du Worker : métadonnées seules, aucun ancien catalogue exposé.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const rawBundle=JSON.parse(await read('catalogue-manifest.json'));
const strip=source=>source.replace(/^import .*$/gm,'').replace(/^export \{ ZapAuth \};?$/gm,'').replace(/^export (?=(?:async )?function|class)/gm,'');
const manifest=strip(await read('worker/manifest.mjs'));
const auth=strip(await read('worker/auth.mjs'));
const playback=strip(await read('worker/playback.mjs'));
const routes=strip(await read('worker/index.mjs')).replace('export default {','const application = {');
const paths=[['/','index.html','text/html'],['/style.css','style.css','text/css'],['/navigation.js','navigation.js','text/javascript'],['/zap.js','zap.js','text/javascript']];
const assets=await Promise.all(paths.map(async ([path,file,mime])=>[path,[mime,await read(file)]]));
const out=[
  '// ZAP x SAYURI | Généré par npm run standalone; ne pas modifier à la main.',
  'const rawBundle='+JSON.stringify(rawBundle)+';',
  manifest,auth,playback,routes,
  'const staticFiles = new Map('+JSON.stringify(assets)+');',
  `const ASSETS = {
  fetch(req) {
    const path=new URL(req.url).pathname;
    if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    if(path==='/index.html')return Response.redirect(new URL('/',req.url).href,301);
    const file=staticFiles.get(path);
    if(!file)return new Response(null,{status:404});
    return new Response(req.method==='HEAD'?null:file[1],{headers:{
      'Content-Type':file[0]+'; charset=utf-8',
      'Cache-Control':'public, max-age=0, must-revalidate',
      'Referrer-Policy':'no-referrer',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'
    }});
  }
};
export { ZapAuth };
export default { fetch(request,env={}) { return application.fetch(request,{ ...env, ASSETS }); } };`
];
await mkdir(new URL('cloudflare/',root),{recursive:true});
await writeFile(new URL('cloudflare/worker.js',root),out.join('\n')+'\n');
