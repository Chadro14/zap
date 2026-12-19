import '../catalogue.js'
import {checkSource,identify} from './providers.mjs'

const works = globalThis.zapCatalogue
const index = new Map(works.map(w=>[w.id,w]))
const parts = works.flatMap(w=>w.parts)
const all = parts.flatMap(p=>p.sources)
const providers = ['youtube','peertube','wikimedia']
const counts = Object.fromEntries(providers.map(k=>[k,all.filter(s=>s.provider===k).length]))
for (const source of all) identify(source)
function normalize(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/['’]/g,' ')
}

function json(req, value, status=200, cache='no-store') {
  const headers = {
    'Content-Type':'application/json; charset=utf-8',
    'X-Content-Type-Options':'nosniff',
    'Cache-Control': cache,
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy':'no-referrer'
  }
  if (status===405) headers.Allow='GET, HEAD'
  return new Response(req.method==='HEAD'?null:JSON.stringify(value),{status,headers})
}

function catalogue(req,url) {
  const p = url.searchParams
  const q = normalize((p.get('q')||'').trim())
  const format = p.get('format'), provider = p.get('source'), audio = p.get('audio')
  if (q.length>100 || (format && !works.some(w=>w.format===format)) ||
      (provider && !providers.includes(provider)) || (audio && audio!=='fr'))
    return json(req,{error:'Filtre invalide'},400)
  const items=works.filter(w=>
    (!q || normalize([w.title,w.note,...w.parts.flatMap(p=>[p.name,...p.sources.map(s=>s.author)])].join(' ')).includes(q)) &&
    (!format || w.format===format) &&
    (!provider || w.parts.some(p=>p.sources.some(s=>s.provider===provider))) &&
    (!audio || w.parts.every(p=>p.sources.some(s=>s.audioAt!=null))))
  return json(req,{country:'CD',count:items.length,items},200,url.search?'no-store':'public, max-age=120')
}

export async function route(req,env={},network=fetch,cache=(typeof caches==='undefined'?undefined:caches.default)) {
  const url = new URL(req.url)
  const path = url.pathname
  if (path!=='/api' && !path.startsWith('/api/')) return env.ASSETS.fetch(req)
  if (req.method!=='GET' && req.method!=='HEAD') return json(req,{error:'Lecture seule'},405)
  if (path==='/api/health') return json(req,{ok:true,service:'zap',version:2})
  if (path==='/api/stats') return json(req,{
    country:'CD',titles:works.length,links:all.length,providers:counts,
    parts:parts.length, withAlternative:parts.filter(p=>p.sources.length>1).length,
    newTitles:works.filter(w=>w.nouveau).length, youtubePlayer:'iframe-api',
    sampledFrench:works.filter(w=>w.parts.every(p=>p.sources.some(s=>s.audioAt!=null))).length,
    verifiedPlaybackCD:0, youtubeMode:env.YOUTUBE_API_KEY?'youtube-data':'oembed'
  })
  if (path==='/api/catalogue') return catalogue(req,url)
  const match=path.match(/^\/api\/titres\/([a-z0-9-]+)(?:\/parties\/([1-9][0-9]{0,3}))?$/)
  const item = match && index.get(match[1])
  if (!item) return json(req,{error:'Ressource inconnue'},404)
  if (url.search) return json(req,{error:'Aucun paramètre attendu'},400)
  if (!match[2]) return json(req,item,200,'public, max-age=120')
  const number = Number(match[2])
  const part = item.parts[number-1]
  if (!part) return json(req,{error:'Partie inconnue'},404)
  if (req.method==='HEAD') return json(req,null)
  const sources = await Promise.all(part.sources.map(async source=>({
    ...source,check:await checkSource(source,env,url.origin,network,cache)
  })))
  return json(req,{id:item.id,number,name:part.name,country:'CD',sources})
}

export default {
  async fetch(req,env) {
    try { return await route(req,env) }
    catch { return json(req,{error:'Service temporairement indisponible'},503) }
  }
}
