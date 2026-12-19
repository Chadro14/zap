const hosts = new Set([
  'videos.domainepublic.net', 'media.fsfe.org', 'tube.aquilenet.fr',
  'indymotion.fr', 'videos.cemea.org', 'aperi.tube'
])
const agent = 'ZapRDC/1.0 (https://github.com/Chadro14/zap)'
const inflight = new Map()
const maxBytes = 384 * 1024
const deadline = 7000

function validURL(value) {
  const u = new URL(value)
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw Error('URL incorrecte')
  return u
}

// L’appelant fournit un identifiant du catalogue. Les URL viennent exclusivement
// de la sélection vérifiée à la compilation et des points d’accès fixes ci-dessous.
export function identify(source) {
  const u = validURL(source.url)
  const p = validURL(source.player)
  if (source.provider === 'youtube') {
    const id = u.searchParams.get('v')
    if (!/^[\w-]{11}$/.test(id || '') || source.url !== 'https://www.youtube.com/watch?v=' + id ||
        source.player !== 'https://www.youtube.com/embed/' + id) throw Error('Source YouTube incorrecte')
    return id
  }
  if (source.provider === 'peertube') {
    const id = u.pathname.match(/^\/videos\/watch\/([a-f0-9-]{36})$/)?.[1]
    if (!id || !hosts.has(u.hostname) || u.origin !== p.origin ||
        !/^\/videos\/embed\/[\w-]+$/.test(p.pathname) || p.searchParams.get('p2p') !== '0' ||
        p.searchParams.get('autoplay') !== '0') throw Error('Source PeerTube incorrecte')
    return id
  }
  if (source.provider === 'wikimedia' && u.hostname === 'commons.wikimedia.org' &&
      u.pathname.startsWith('/wiki/File:') && p.hostname === 'upload.wikimedia.org' &&
      /^\/wikipedia\/commons\/.+\.(webm|ogv|mp4)$/i.test(p.pathname)) {
    return decodeURIComponent(u.pathname.slice(6))
  }
  throw Error('Source non reconnue')
}

async function requestJSON(url, network) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deadline)
  let body
  try {
    const res = await network(url, {
      signal: controller.signal, redirect: 'manual', cache: 'no-store',
      headers: { Accept: 'application/json', 'User-Agent': agent }
    })
    body = res.body
    if (res.status === 404 || res.status === 410) return { missing: true }
    if (!res.ok || !/^application\/(?:[\w.+-]+\+)?json\b/i.test(res.headers.get('content-type') || '') ||
        Number(res.headers.get('content-length')) > maxBytes) throw Error('Métadonnées indisponibles')
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = '', size = 0
    try {
      while (true) {
        const {done, value} = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > maxBytes) throw Error('Fiche trop volumineuse')
        buffer += decoder.decode(value, {stream:true})
      }
    } finally { reader.releaseLock() }
    const data = JSON.parse(buffer + decoder.decode())
    if (!data || data.error) throw Error('Fiche en erreur')
    return data
  } finally {
    clearTimeout(timer)
    if (body && !body.locked) await body.cancel().catch(()=>{})
  }
}

export function regionCD(rule) {
  if (Array.isArray(rule?.blocked) && rule.blocked.includes('CD')) return 'excluded'
  if (Array.isArray(rule?.allowed)) return rule.allowed.includes('CD') ? 'listed' : 'excluded'
  return 'unrestricted'
}

const result = (status, via, extra = {}) => ({status, via, region:'unknown', ...extra})
const revised = (s, seconds) => Math.abs(s.seconds - seconds) > Math.max(5, s.seconds * .02)

export async function inspect(source, key, network = fetch) {
  const id = identify(source)
  if (source.provider === 'youtube') {
    if (!key) {
      const doc = await requestJSON('https://www.youtube.com/oembed?url=' + source.url + '&format=json', network)
      if (doc.missing) return result('unavailable','oembed')
      if (!doc.html?.includes('/embed/' + id) || !doc.title) throw Error('oEmbed incomplet')
      return result('metadata','oembed')
    }
    const api = new URL('https://www.googleapis.com/youtube/v3/videos')
    api.search = new URLSearchParams({part:'status,contentDetails,snippet', id, key,
      fields:'items(id,status(privacyStatus,embeddable),contentDetails(regionRestriction,duration),snippet(defaultAudioLanguage))'}).toString()
    const data = await requestJSON(api.href, network)
    if (!Array.isArray(data.items)) throw Error('Réponse YouTube incorrecte')
    const item = data.items.find(x => x.id === id)
    if (!item) return result('unavailable','youtube-data')
    if (!item.contentDetails || !item.status) throw Error('Métadonnées manquantes')
    const region = regionCD(item.contentDetails.regionRestriction)
    const blocked = item.status.privacyStatus !== 'public' || !item.status.embeddable
    const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(item.contentDetails.duration)
    const seconds = match?.slice(1).reduce((t,x,i)=> t+Number(x||0)*[86400,3600,60,1][i],0)
    const status = blocked ? 'unavailable' : region === 'excluded' ? 'excluded' :
      !seconds || revised(source,seconds) ? 'review' : 'metadata'
    return result(status,'youtube-data',{region})
  }
  if (source.provider === 'peertube') {
    const json = await requestJSON(new URL(source.url).origin+'/api/v1/videos/'+id, network)
    if (json.missing) return result('unavailable','peertube')
    if (json.uuid !== id || !json.privacy || !(json.duration>0)) throw Error('Fiche PeerTube incorrecte')
    if (json.privacy.id !== 1 || json.requiresPassword || json.blacklisted || json.nsfw ||
        (json.state && json.state.id !== 1)) return result('unavailable','peertube')
    const changed = revised(source,json.duration) ||
      (json.embedPath && json.embedPath !== new URL(source.player).pathname)
    return result(changed?'review':'metadata','peertube')
  }
  const api = new URL('https://commons.wikimedia.org/w/api.php')
  api.search = new URLSearchParams({action:'query',titles:id,prop:'videoinfo',viprop:'url|size|duration',format:'json'}).toString()
  const doc = await requestJSON(api.href,network)
  const page = Object.values(doc.query?.pages || {})[0]
  if (page && 'missing' in page) return result('unavailable','mediawiki')
  const media = page?.videoinfo?.[0]
  if (!media?.url || !(media.duration>0)) throw Error('Fiche Commons incorrecte')
  const player = media.url.split('?')[0]
  identify({...source,player})
  const changed = revised(source,media.duration) || decodeURIComponent(player) !== decodeURIComponent(source.player)
  return result(changed?'review':'metadata','mediawiki')
}

export async function checkSource(source, env, origin, network = fetch, cache = (typeof caches==='undefined'?undefined:caches.default)) {
  const id = identify(source)
  const mode = source.provider === 'youtube' && env.YOUTUBE_API_KEY ? 'data' : 'public'
  const path = [source.provider,mode,new URL(source.url).hostname,id,source.seconds,source.player]
    .map(encodeURIComponent).join('/')
  const cacheKey = new Request(origin + '/.zap-cache/v1/' + path)
  const pending = inflight.get(cacheKey.url)
  if (pending) return pending
  const operation = (async()=>{
    let hit
    try { hit = await cache?.match(cacheKey) } catch { /* cache facultatif */ }
    if (hit) return hit.json()
    let state
    try { state = await inspect(source,env.YOUTUBE_API_KEY,network) }
    catch { state = result('unknown',source.provider) }
    const checked = {...state,at:new Date().toISOString()}
    const ttl = state.status === 'unknown' ? 60 : state.status === 'metadata' ? 21600 : 900
    if (cache) {
      try {
        await cache.put(cacheKey, Response.json(checked,{headers:{'Cache-Control':'public, max-age='+ttl}}))
      } catch { /* servir le résultat même sans cache */ }
    }
    return checked
  })()
  inflight.set(cacheKey.url,operation)
  try { return await operation } finally { inflight.delete(cacheKey.url) }
}
