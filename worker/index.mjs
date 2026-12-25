import rawBundle from '../catalogue-manifest.json' with { type: 'json' };
import { normalizeManifest, loadManifest } from './manifest.mjs';
import { createAuthHandler, verifyZapSession, ZapAuth } from './auth.mjs';
import { resolvePlayback, servePlayback } from './playback.mjs';

const bundledManifest = normalizeManifest(rawBundle);
const safeAssets = new Set(['/', '/index.html', '/style.css', '/navigation.js', '/zap.js']);
const formats = new Set(['film', 'serie', 'anime']);
const mediaRights = new Set(['authorized','unverified']);
export { ZapAuth };

function normalizeSearch(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,' ');
}
function jsonReply(req, value, status = 200, methods) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer'
  };
  if (methods) headers.Allow = methods;
  return new Response(req.method === 'HEAD' ? null : JSON.stringify(value), { status, headers });
}

function catalogueReply(req, url, manifest) {
  const params = url.searchParams;
  const q = normalizeSearch(params.get('q')).trim();
  const kind = params.get('kind'), rights = params.get('rights');
  if (q.length > 100 || kind && !formats.has(kind) || rights && !mediaRights.has(rights) ||
      Array.from(params.keys()).some(key => !['q','kind','rights'].includes(key)) ||
      ['q','kind','rights'].some(key => params.getAll(key).length > 1)) {
    return jsonReply(req, { error: 'Filtre invalide' }, 400);
  }
  const number = q.replace(/^n[°ºo]?\s*/, '');
  const items = manifest.items.filter(item => {
    const text = normalizeSearch([item.id, item.title, item.kind, item.description, item.genre, item.year].filter(Boolean).join(' '));
    return (!q || text.includes(q) || /^\d+$/.test(number) && Number(number)===Number(item.id)) &&
      (!kind || item.kind===kind) && (!rights || item.rightsStatus===rights);
  });
  return jsonReply(req, { version: 1, country: 'CD', mode: manifest.mode, count: items.length, items });
}

export async function route(req, env = {}, network = fetch) {
  const url = new URL(req.url), path = url.pathname;
  if (path !== '/api' && !path.startsWith('/api/')) {
    // Même une ancienne compilation ASSETS ne peut exposer le catalogue vidéo abandonné.
    const poster = /^\/posters\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(path);
    if ((!safeAssets.has(path) && !poster) || !env.ASSETS) return new Response(null,{ status:404 });
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    return env.ASSETS.fetch(req);
  }

  if (path.startsWith('/api/auth/')) {
    return await createAuthHandler(req, env) || jsonReply(req,{error:'Ressource inconnue'},404);
  }
  if (req.method!=='GET' && req.method!=='HEAD') return jsonReply(req,{error:'Lecture seule'},405,'GET, HEAD');
  if (path==='/api/health') return jsonReply(req,{ok:true,service:'zap',version:3});
  if (path==='/api/access/state') return jsonReply(req,{authenticated:await verifyZapSession(req,env)});
  if (path!=='/api/catalogue' && path!=='/api/stats' && !/^\/api\/titres\/\d{2,6}(?:\/(?:playback|media))?$/.test(path)) {
    return jsonReply(req,{error:'Ressource inconnue'},404);
  }
  if (url.search && path !== '/api/catalogue') return jsonReply(req,{error:'Aucun paramètre attendu'},400);
  const manifest = await loadManifest(bundledManifest, env, network);
  if (path==='/api/catalogue') return catalogueReply(req,url,manifest);
  if (path==='/api/stats') {
    const declared=manifest.items.filter(item=>item.rightsStatus==='authorized').length;
    return jsonReply(req,{
      version:1,country:'CD',mode:manifest.mode,references:manifest.items.length,
      rightsAuthorizedDeclared:declared,rightsUnverified:manifest.items.length-declared,
      mediaPlayable:typeof env.ZAP_PLAYBACK?.fetch==='function'&&declared?null:0,verifiedPlaybackCD:0
    });
  }
  const match=path.match(/^\/api\/titres\/(\d{2,6})(\/(?:playback|media))?$/);
  const item=manifest.items.find(w=>w.id===match[1]);
  if (!item) return jsonReply(req,{error:'Référence inconnue'},404);
  if (!match[2]) return jsonReply(req,item);
  if (item.rightsStatus!=='authorized') return jsonReply(req,{error:'Diffusion non autorisée'},403);
  if (!await verifyZapSession(req,env)) return jsonReply(req,{error:'Appareil non validé'},401);
  const proof=await resolvePlayback(env,item);
  if(!proof)return jsonReply(req,{error:'Lecteur autorisé non configuré'},503);
  if(match[2]==='/media')return servePlayback(req,env,item,proof);
  return jsonReply(req,{media:'/api/titres/'+item.id+'/media',contentType:proof.contentType});
}

export default {
  async fetch(req,env) {
    try { return await route(req,env); }
    catch { return jsonReply(req,{error:'Service temporairement indisponible'},503); }
  }
};
