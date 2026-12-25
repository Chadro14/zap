// ZAP: single-use, WhatsApp-confirmed browser sessions. No production fallback.
// The singleton SQLite-backed Durable Object serializes account/device mutations.
const CHALLENGE_MS = 10 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const DEVICE_COOKIE = '__Host-zap_device';
const SESSION_COOKIE = '__Host-zap_session';
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const STRONG_RE = /^[A-Za-z0-9_-]{43}$/;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const HEX_RE = /^[a-f0-9]{64}$/;
const MAX_BODY = 4096;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });
const AUTH_ROOT = '/api/auth/';
const ROUTES = new Set(['request', 'status', 'redeem', 'revoke', 'confirm']);

function authJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
function authError(error, status = 400) { return authJson({ error }, status); }
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function exactly(obj, keys) {
  return isRecord(obj) && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));
}
function isStrong(s) { return typeof s === 'string' && STRONG_RE.test(s); }
function isId(s) { return typeof s === 'string' && ID_RE.test(s); }
function isHash(s) { return typeof s === 'string' && HEX_RE.test(s); }
function rand(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}
function randBase64(length) {
  return btoa(String.fromCharCode(...rand(length))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomCode() {
  return [...rand(8)].map(b => CODE_ALPHABET[b & 31]).join('');
}
function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2,'0')).join('');
}
async function authHash(domain, value) {
  return bytesToHex(await crypto.subtle.digest('SHA-256', textEncoder.encode(`zap-auth-v1:${domain}:\0${value}`)));
}
function getCookie(request, name) {
  const matching = (request.headers.get('Cookie') || '').split(';').map(s => s.trim())
    .filter(s => s.startsWith(name + '='));
  if (matching.length !== 1) return null;
  const value = matching[0].slice(name.length + 1);
  // Both cookies are opaque 256-bit base64url strings, never raw phone/account IDs.
  return isStrong(value) ? value : null;
}
function cookie(name, value, maxAge = SESSION_MS / 1000) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
function setCookie(response, name, value, maxAge) {
  const r = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
  r.headers.append('Set-Cookie', cookie(name, value, maxAge));
  return r;
}
function authConfigured(env) {
  const ns = env?.ZAP_AUTH;
  const key = env?.ZAP_SAYURI_SECRET;
  return !!(ns && typeof ns.idFromName === 'function' && typeof ns.get === 'function'
    && typeof key === 'string' && textEncoder.encode(key).length >= 32);
}
async function authCall(env, action, payload) {
  if (!authConfigured(env)) return authError('auth_unavailable', 503);
  try {
    const stub = env.ZAP_AUTH.get(env.ZAP_AUTH.idFromName('zap-auth-v1'));
    return await stub.fetch(new Request('https://zap-auth.internal/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }));
  } catch {
    // Never switch to insecure memory state when the durable backend is unavailable.
    return authError('auth_unavailable', 503);
  }
}
async function readBoundedJson(request) {
  if ((request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') return null;
  const suppliedLength = request.headers.get('Content-Length');
  if (suppliedLength !== null && (!/^\d+$/.test(suppliedLength) || Number(suppliedLength) > MAX_BODY)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let index = 0;
    for (const chunk of chunks) { bytes.set(chunk, index); index += chunk.byteLength; }
    const raw = textDecoder.decode(bytes);
    const value = JSON.parse(raw);
    return isRecord(value) ? { raw, value } : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
/** Trusted server-side Sayuri signature; never sign from browser or expose key. */
async function signedConfirmation(request, raw, secret) {
  const timestamp = request.headers.get('X-Zap-Timestamp') || '';
  const nonce = request.headers.get('X-Zap-Nonce') || '';
  const signature = request.headers.get('X-Zap-Signature') || '';
  if (!/^\d{10}$/.test(timestamp) || !isId(nonce) || !HEX_RE.test(signature)) return null;
  const t = Number(timestamp) * 1000;
  if (Math.abs(Date.now() - t) > 30_000) return null;
  const key = await crypto.subtle.importKey('raw', textEncoder.encode(secret),
    { name:'HMAC', hash:'SHA-256' }, false, ['verify']);
  const signed = `${timestamp}\n${nonce}\nPOST\n/api/auth/confirm\n${raw}`;
  const digest = new Uint8Array(signature.match(/../g).map(v => parseInt(v, 16)));
  if (!(await crypto.subtle.verify('HMAC', key, digest, textEncoder.encode(signed)))) return null;
  return authHash('nonce', nonce);
}
async function authIP(request) {
  // Cloudflare supplies this header at the Worker boundary. Never trust X-Forwarded-For.
  const ip = request.headers.get('CF-Connecting-IP');
  if (typeof ip !== 'string' || !/^[0-9A-Fa-f:.]{3,64}$/.test(ip)) return null;
  return authHash('ip', ip);
}

/** Mount before other routes and before the GET/HEAD-only media handler. */
export async function createAuthHandler(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(AUTH_ROOT)) return null;
  const action = url.pathname.slice(AUTH_ROOT.length);
  if (!ROUTES.has(action) || url.search) return authError('not_found', 404);
  if (request.method !== 'POST') return authError('method_not_allowed', 405);
  if (url.protocol !== 'https:' || !authConfigured(env)) return authError('auth_unavailable', 503);
  // Auth uses cookies only on same-origin browser requests, with no permissive CORS.
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== url.origin) return authError('forbidden', 403);
  // Modern browsers additionally identify same-site sibling/cross-site fetches;
  // on older TV browsers the strict cookie, Origin check and JSON-only API
  // still prevent ordinary form-based CSRF. Server callback omits these headers.
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (action !== 'confirm' && ['same-site','cross-site'].includes(fetchSite)) return authError('forbidden',403);
  const body = await readBoundedJson(request);
  if (!body) return authError('invalid_request');
  const value = body.value;

  if (action === 'confirm') {
    // A callback is allowed only from the explicitly trusted Sayuri integration,
    // not from a browser or from unverified/unauthorized WhatsApp participants.
    const nonce = await signedConfirmation(request, body.raw, env.ZAP_SAYURI_SECRET);
    if (!nonce) return authError('forbidden', 403);
    if (!exactly(value, ['code', 'accountId']) || typeof value.code !== 'string'
        || !CODE_RE.test(value.code) || !isStrong(value.accountId)) return authError('invalid_request');
    // Even the server-provided pseudonym is hashed before durable storage.
    const ipHash = await authIP(request);
    if (!ipHash) return authError('auth_unavailable',503);
    return authCall(env, 'confirm', {
      nonce, codeHash: await authHash('code', value.code), accountHash: await authHash('account', value.accountId), ipHash,
    });
  }

  const ipHash = await authIP(request);
  if (!ipHash) return authError('auth_unavailable', 503);
  let device = getCookie(request, DEVICE_COOKIE);
  if (action === 'request') {
    if (!exactly(value, [])) return authError('invalid_request');
    device ||= randBase64(32);
    const challengeId = randBase64(16), code = randomCode(), token = randBase64(32);
    // Persist hashes only; raw token exists only in the browser response and memory.
    const result = await authCall(env, 'request', {
      challengeId, codeHash: await authHash('code', code), tokenHash: await authHash('token', token),
      deviceHash: await authHash('device', device), ipHash,
    });
    if (!result.ok) return result;
    const internal = await result.json();
    if (!Number.isFinite(internal.expiresAt)) return authError('auth_unavailable', 503);
    return setCookie(authJson({ challengeId, code, token, expiresAt: internal.expiresAt }), DEVICE_COOKIE, device);
  }

  if (action === 'revoke') {
    if (!exactly(value, [])) return authError('invalid_request');
    const session = getCookie(request, SESSION_COOKIE);
    if (device && session) {
      const result = await authCall(env, 'revoke', {
        deviceHash: await authHash('device', device), sessionHash: await authHash('session', session), ipHash,
      });
      if (!result.ok) return result;
    }
    return setCookie(authJson({ status:'revoked' }), SESSION_COOKIE, '', 0);
  }
  if (!device) return authError('not_found', 404);
  const deviceHash = await authHash('device', device);
  if (action === 'status') {
    if (!exactly(value, ['challengeId']) || !isId(value.challengeId)) return authError('invalid_request');
    return authCall(env, action, { challengeId:value.challengeId, deviceHash, ipHash });
  }
  if (action === 'redeem') {
    if (!exactly(value, ['challengeId','token']) || !isId(value.challengeId) || !isStrong(value.token)) {
      return authError('invalid_request');
    }
    const session = randBase64(32);
    const result = await authCall(env, 'redeem', {
      challengeId:value.challengeId, deviceHash, ipHash,
      tokenHash: await authHash('token', value.token), sessionHash: await authHash('session', session),
    });
    if (!result.ok) return result;
    const internal = await result.json();
    if (!Number.isFinite(internal.expiresAt)) return authError('auth_unavailable', 503);
    let response = setCookie(authJson({ expiresAt:internal.expiresAt }), DEVICE_COOKIE, device);
    response = setCookie(response, SESSION_COOKIE, session);
    return response;
  }
  return authError('not_found', 404);
}

/** A media route must ALSO enforce the independent rights/availability gate. */
export async function verifyZapSession(request, env) {
  try {
    if (new URL(request.url).protocol !== 'https:' || !authConfigured(env)) return false;
    const device = getCookie(request, DEVICE_COOKIE), session = getCookie(request, SESSION_COOKIE);
    if (!device || !session) return false;
    const result = await authCall(env, 'verify', {
      deviceHash: await authHash('device', device), sessionHash: await authHash('session', session),
    });
    return result.status === 200 && (await result.json()).authorized === true;
  } catch { return false; }
}

/** SQLite Durable Object. No public route maps to the internal verify endpoint. */
export class ZapAuth {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.sql = this.storage.sql;
    // Synchronous initialization; SQL-backed DO required.
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS challenges(
        id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL,
        device_hash TEXT NOT NULL, expires INTEGER NOT NULL, account_hash TEXT,
        consumed INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS challenges_exp ON challenges(expires);
      CREATE TABLE IF NOT EXISTS sessions(
        session_hash TEXT PRIMARY KEY, account_hash TEXT NOT NULL,
        device_hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_hash);
      CREATE INDEX IF NOT EXISTS sessions_exp ON sessions(expires);
      CREATE TABLE IF NOT EXISTS rates(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS rates_exp ON rates(expires);
      CREATE TABLE IF NOT EXISTS nonces(hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS nonces_exp ON nonces(expires);
    `);
  }
  query(sql, ...args) { return this.sql.exec(sql, ...args).toArray(); }
  first(sql, ...args) { return this.query(sql, ...args)[0]; }
  clean(now) {
    for (const table of ['challenges','sessions','rates','nonces']) this.sql.exec(`DELETE FROM ${table} WHERE expires <= ?`, now);
  }
  rate(now, limits) {
    const rows = limits.map(([key, limit, ttl]) => [key, limit, ttl,
      this.first('SELECT count, expires FROM rates WHERE key = ?', key)]);
    if (rows.some(([,limit,,row]) => row && Number(row.count) >= limit)) return false;
    for (const [key,,ttl,row] of rows) {
      this.sql.exec('INSERT INTO rates(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=excluded.count,expires=excluded.expires',
        key, Number(row?.count || 0) + 1, row?.expires || now + ttl);
    }
    return true;
  }
  async fetch(request) {
    try {
      if (request.method !== 'POST') return authError('method_not_allowed',405);
      const action = new URL(request.url).pathname.slice(1);
      const body = await readBoundedJson(request);
      if (!body) return authError('invalid_request');
      const result = this.storage.transactionSync(() => this.handle(action,body.value,Date.now()));
      return authJson(result.value,result.status);
    } catch { return authError('auth_unavailable',503); }
  }
  handle(action,p,now) {
    const reply = (value,status=200) => ({ value, status });
    const err = (error,status=400) => reply({ error },status);
    // Only Worker-sanitized hashed payloads can drive the object.
    if (action === 'verify') {
      if (!exactly(p,['deviceHash','sessionHash']) || !isHash(p.deviceHash) || !isHash(p.sessionHash)) return err('invalid_request');
      // No write or rate counter on every media range/fragment request.
      const valid = this.first('SELECT 1 AS allowed FROM sessions WHERE device_hash=? AND session_hash=? AND expires>?',p.deviceHash,p.sessionHash,now);
      return reply({ authorized: !!valid },valid?200:403);
    }
    this.clean(now);
    if (action === 'confirm') {
      if (!exactly(p,['nonce','codeHash','accountHash','ipHash']) || ![p.nonce,p.codeHash,p.accountHash,p.ipHash].every(isHash)) return err('invalid_request');
      if (!this.rate(now, [['confirm:all',300,60_000],['confirm:ip:'+p.ipHash,100,60_000],['confirm:acct:'+p.accountHash,12,CHALLENGE_MS]])) return err('rate_limited',429);
      if (this.first('SELECT 1 FROM nonces WHERE hash=?',p.nonce)) return err('replay',409);
      // Consume the callback nonce even if the challenge is wrong; valid replays are blocked.
      this.sql.exec('INSERT INTO nonces(hash,expires) VALUES(?,?)',p.nonce,now+120_000);
      const challenge = this.first('SELECT id, account_hash, consumed FROM challenges WHERE code_hash=? AND expires>?',p.codeHash,now);
      if (!challenge) return err('not_found',404);
      if (challenge.account_hash || challenge.consumed) return err('already_confirmed',409);
      this.sql.exec('UPDATE challenges SET account_hash=? WHERE id=?',p.accountHash,challenge.id);
      return reply({ status:'confirmed' });
    }
    if (!isHash(p.deviceHash) || !isHash(p.ipHash)) return err('invalid_request');
    if (action === 'request') {
      if (!exactly(p,['challengeId','codeHash','tokenHash','deviceHash','ipHash']) || !isId(p.challengeId)
          || !isHash(p.codeHash) || !isHash(p.tokenHash)) return err('invalid_request');
      if (!this.rate(now,[['req:all',300,CHALLENGE_MS],['req:ip:'+p.ipHash,8,CHALLENGE_MS],['req:dev:'+p.deviceHash,5,CHALLENGE_MS]])) return err('rate_limited',429);
      const expiresAt = now+CHALLENGE_MS;
      // Random collisions are negligible but must fail closed.
      if (this.first('SELECT 1 FROM challenges WHERE id=? OR code_hash=?',p.challengeId,p.codeHash)) return err('retry_request',409);
      this.sql.exec('INSERT INTO challenges(id,code_hash,token_hash,device_hash,expires) VALUES(?,?,?,?,?)',p.challengeId,p.codeHash,p.tokenHash,p.deviceHash,expiresAt);
      return reply({ expiresAt },201);
    }
    if (action === 'revoke') {
      if (!exactly(p,['deviceHash','sessionHash','ipHash']) || !isHash(p.sessionHash)) return err('invalid_request');
      this.sql.exec('DELETE FROM sessions WHERE device_hash=? AND session_hash=?',p.deviceHash,p.sessionHash);
      return reply({ status:'revoked' });
    }
    if (!isId(p.challengeId)) return err('invalid_request');
    if (action === 'status') {
      if (!exactly(p,['challengeId','deviceHash','ipHash'])) return err('invalid_request');
      if (!this.rate(now,[['status:all',5000,60_000],['status:ip:'+p.ipHash,200,60_000]])) return err('rate_limited',429);
      const challenge = this.first('SELECT account_hash, expires, consumed FROM challenges WHERE id=? AND device_hash=? AND expires>?',p.challengeId,p.deviceHash,now);
      if (!challenge) return err('not_found',404);
      if (!this.rate(now,[['poll:'+p.challengeId,35,60_000]])) return err('rate_limited',429);
      if (challenge.consumed) return err('already_used',409);
      return reply({ status:challenge.account_hash?'confirmed':'pending',expiresAt:challenge.expires });
    }
    if (action === 'redeem') {
      if (!exactly(p,['challengeId','deviceHash','ipHash','tokenHash','sessionHash']) || !isHash(p.tokenHash) || !isHash(p.sessionHash)) return err('invalid_request');
      if (!this.rate(now,[['redeem:all',300,60_000],['redeem:ip:'+p.ipHash,20,60_000],['redeem:dev:'+p.deviceHash,10,60_000]])) return err('rate_limited',429);
      const challenge = this.first('SELECT account_hash,consumed FROM challenges WHERE id=? AND device_hash=? AND token_hash=? AND expires>?',p.challengeId,p.deviceHash,p.tokenHash,now);
      if (!challenge) return err('not_found',404);
      if (challenge.consumed) return err('already_used',409);
      if (!challenge.account_hash) return err('not_confirmed',403);
      // Same device can refresh. Third distinct active device is denied.
      // Count & insert & token consume execute in the SAME SQLite transaction.
      const count = this.first('SELECT COUNT(*) AS n FROM sessions WHERE account_hash=? AND device_hash<>? AND expires>?',challenge.account_hash,p.deviceHash,now);
      if (Number(count.n) >= 2) return err('device_limit',409);
      this.sql.exec('DELETE FROM sessions WHERE device_hash=?',p.deviceHash);
      const expiresAt = now+SESSION_MS;
      this.sql.exec('INSERT INTO sessions(session_hash,account_hash,device_hash,expires) VALUES(?,?,?,?)',p.sessionHash,challenge.account_hash,p.deviceHash,expiresAt);
      this.sql.exec('UPDATE challenges SET consumed=1 WHERE id=?',p.challengeId);
      return reply({ expiresAt });
    }
    return err('not_found',404);
  }
}
