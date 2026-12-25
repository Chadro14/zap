// ZAP ne reçoit que les métadonnées de Sayuri. Aucune URL de vidéo ni aucun secret n'est publié.
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 5000;
const KINDS = new Set(['film', 'serie', 'anime']);
const RIGHTS = new Set(['unverified', 'authorized']);
const manifestCache = new Map();

function cleanText(value, limit, required = false) {
  if (typeof value !== 'string') {
    if (required) throw Error('Champ texte absent');
    return undefined;
  }
  const result = value.trim();
  if (!result && required) throw Error('Champ texte vide');
  if (!result) return undefined;
  if (result.length > limit || /[\u0000-\u001f\u007f]/.test(result)) {
    if (required) throw Error('Champ texte invalide');
    return undefined;
  }
  return result;
}
function optionalNumber(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

export function normalizeManifest(raw) {
  if (raw?.version !== 1 || !Array.isArray(raw.items) || raw.items.length > MAX_ITEMS) {
    throw Error('Manifeste Sayuri incompatible');
  }
  const ids = new Set();
  const items = raw.items.map(item => {
    if (!item || typeof item.id !== 'string' || !/^\d{2,6}$/.test(item.id) || Number(item.id) < 1) {
      throw Error('Numéro de média invalide');
    }
    const numericId = Number(item.id);
    if (ids.has(numericId)) throw Error('Numéro de média dupliqué');
    ids.add(numericId);
    if (!KINDS.has(item.kind) || !RIGHTS.has(item.rightsStatus)) throw Error('Type ou droits invalides');
    // Projection explicite : ne jamais faire ...item (peut contenir une URL, un token ou une clé).
    const result = {
      id: item.id,
      title: cleanText(item.title, 250, true),
      kind: item.kind,
      rightsStatus: item.rightsStatus
    };
    const year = optionalNumber(item.year, 1880, 2200);
    const episode = optionalNumber(item.episode, 0, 99999);
    const season = optionalNumber(item.season, 0, 999);
    const duration = optionalNumber(item.durationSeconds, 1, 7 * 24 * 60 * 60);
    const description = cleanText(item.description, 2000);
    const genre = cleanText(item.genre, 100);
    if (year !== undefined) result.year = year;
    if (episode !== undefined) result.episode = episode;
    if (season !== undefined) result.season = season;
    if (duration !== undefined) result.durationSeconds = duration;
    if (description) result.description = description;
    if (genre) result.genre = genre;
    // Affiches : seules les images locales ajoutées à la liste de construction sont admises.
    if (typeof item.poster === 'string' && /^\/posters\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(item.poster)) {
      result.poster = item.poster;
    }
    return result;
  });
  items.sort((a, b) => Number(a.id) - Number(b.id));
  return { version: 1, items };
}

function remoteConfig(env) {
  if (!env.SAYURI_MANIFEST_URL && !env.SAYURI_MANIFEST_TOKEN) return null;
  if (!env.SAYURI_MANIFEST_URL || typeof env.SAYURI_MANIFEST_TOKEN !== 'string' ||
      env.SAYURI_MANIFEST_TOKEN.length < 32) throw Error('Configuration Sayuri incomplète');
  const url = new URL(env.SAYURI_MANIFEST_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.search) {
    throw Error('URL Sayuri non admise');
  }
  return { url: url.href, token: env.SAYURI_MANIFEST_TOKEN };
}

async function readManifest(config, network) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let response;
  try {
    response = await network(config.url, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + config.token }
    });
    if (!response.ok || response.redirected || response.url && response.url !== config.url ||
        !/^application\/(?:[\w.+-]+\+)?json\b/i.test(response.headers.get('content-type') || '') ||
        Number(response.headers.get('content-length') || 0) > MAX_MANIFEST_BYTES || !response.body) {
      throw Error('Manifeste distant invalide');
    }
    const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
    let total = 0, payload = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_MANIFEST_BYTES) throw Error('Manifeste distant trop volumineux');
        payload += decoder.decode(value, { stream: true });
      }
      payload += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return normalizeManifest(JSON.parse(payload));
  } finally {
    clearTimeout(timer);
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
  }
}

function bundleWithMode(bundle, mode) {
  // Une copie d'urgence ne doit pas annoncer de nouveaux droits après une panne.
  const items = mode === 'bundle-stale' ? bundle.items.map(item => ({ ...item, rightsStatus: 'unverified' })) : bundle.items;
  return { version: 1, mode, items };
}

export async function loadManifest(bundle, env = {}, network = fetch, now = Date.now) {
  let config;
  try { config = remoteConfig(env); }
  catch { return bundleWithMode(bundle, 'bundle-stale'); }
  if (!config) return bundleWithMode(bundle, 'bundle');
  // Le secret n'est jamais inclus dans la réponse ni la clé du cache.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(config.token));
  const key = config.url + ':' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const current = manifestCache.get(key);
  if (current?.pending) return current.pending;
  if (current && current.until > now()) return current.value;
  if (manifestCache.size >= 4 && !manifestCache.has(key)) manifestCache.delete(manifestCache.keys().next().value);
  const pending = (async () => {
    let value;
    try {
      const remote = await readManifest(config, network);
      // Ne pas remplacer un catalogue non vide par un export accidentellement vide.
      const remoteIds = new Set(remote.items.map(item => item.id));
      if (bundle.items.some(item => !remoteIds.has(item.id))) throw Error('Manifeste distant incomplet');
      value = { ...remote, mode: 'remote' };
    } catch { value = bundleWithMode(bundle, 'bundle-stale'); }
    if (!manifestCache.has(key)) return value;
    manifestCache.set(key, { value, until: now() + (value.mode === 'remote' ? 60000 : 10000) });
    return value;
  })();
  manifestCache.set(key, { pending });
  return pending;
}
