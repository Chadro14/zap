// Version autonome pour l’éditeur en ligne de Cloudflare, sans liaison Git ou ASSETS.
// Réutilise le même catalogue, les mêmes sources et le même routeur que Wrangler.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const root = new URL('../',import.meta.url)
const read = path => readFile(new URL(path,root),'utf8')
await import('../catalogue.js')
const providers = (await read('worker/providers.mjs')).replace(/^export /gm,'')
const routes = (await read('worker/index.mjs')).replace(/^import .+$/gm,'')
  .replace('export async function route','async function route')
  .replace('export default {','const application = {')
const out = [
  '// Zap RDC | Fichier généré par npm run standalone. Modifier les sources puis reconstruire.',
  'globalThis.zapCatalogue = '+JSON.stringify(globalThis.zapCatalogue)+';',
  providers,
  routes,
  'const files = new Map([',
  ...await Promise.all([['/','index.html','text/html'],['/zap.js','zap.js','text/javascript'],['/lecteur.js','lecteur.js','text/javascript'],['/style.css','style.css','text/css']]
    .map(async ([path,file,mime])=>'  '+JSON.stringify([path,[mime,await read(file)]])+',')),
  '  ["/catalogue.js",["text/javascript","globalThis.zapCatalogue = "+JSON.stringify(globalThis.zapCatalogue)+";"]]',
  '])',
  `const ASSETS = {
  fetch(req) {
    const path = new URL(req.url).pathname
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
    if (path === '/index.html') return Response.redirect(new URL('/',req.url).href,301)
    const file = files.get(path)
    if (!file) return new Response(null,{status:404})
    return new Response(req.method==='HEAD'?null:file[1],{headers:{
      'Content-Type':file[0]+'; charset=utf-8',
      'Cache-Control':'public, max-age=0, must-revalidate',
      'Referrer-Policy':'strict-origin-when-cross-origin',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
      'X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY'
    }})
  }
}
export default {
  fetch(request, env) {
    return application.fetch(request,{ASSETS,YOUTUBE_API_KEY:env.YOUTUBE_API_KEY})
  }
}
// Fin du Worker Zap RDC`
]
await mkdir(new URL('cloudflare/',root),{recursive:true})
await writeFile(new URL('cloudflare/worker.js',root),out.join('\n')+'\n')
