import {createHash, randomBytes, randomInt} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const TEN = 600_000;
const WEEK = 7 * 86400_000;
const random = () => randomBytes(32).toString('base64url');
const hash = secret => createHash('sha256').update(secret).digest('hex');
const key = v => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v) ? hash(v) : '';
const failure = error => ({error});

// Only this process writes sessions. Short-lived grants never touch disk.
export function createAccess({database, now = Date.now}) {
  const db = new DatabaseSync(database);
  db.exec('CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, account TEXT NOT NULL, until INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS owner ON devices(account)');
  const clean = db.prepare('DELETE FROM devices WHERE until<=?');
  const device = db.prepare('SELECT account, until FROM devices WHERE id=?');
  const drop = db.prepare('DELETE FROM devices WHERE id=?');
  const revoke = db.prepare('DELETE FROM devices WHERE account=?');
  const add = db.prepare('INSERT INTO devices VALUES(?,?,?)');
  const count = db.prepare('SELECT COUNT(*) AS n FROM devices WHERE account=?');
  const users = db.prepare('SELECT DISTINCT account FROM devices');
  const links = new Map(), pairs = new Map(), attempts = new Map();
  let active = new Set(), confirmed = 0, initialized = false;
  function purge() {
    const t = now();
    for (const map of [links,pairs,attempts]) for (const [id,item] of map) if (item.until <= t) map.delete(id);
    clean.run(t);
  }
  function remove(account) {
    revoke.run(account);
    for (const map of [links,pairs]) for (const [id,item] of map) if (item.account === account) map.delete(id);
  }
  function sync(ids) {
    const next = new Set(ids);
    if (!initialized) {
      for (const {account} of users.all()) if (!next.has(account)) remove(account);
      initialized = true;
    }
    for (const id of active) if (!next.has(id)) remove(id);
    active = next;
    confirmed = now();
  }
  const valid = account => active.has(account) && now() - confirmed < 25_000;
  function check(secret) {
    const d = device.get(key(secret));
    return d && d.until > now() && valid(d.account) ? d : null;
  }
  function issue(account) {
    purge();
    if (!valid(account)) return null;
    for (const [id,item] of links) if (item.account === account) links.delete(id);
    const token = random();
    links.set(hash(token),{account,until:now()+TEN});
    return token;
  }
  function pair() {
    purge();
    if (pairs.size >= 256) return failure('busy');
    let code;
    do {code = String(randomInt(0,100_000_000)).padStart(8,'0')} while (pairs.has(code));
    const secret = random();
    pairs.set(code,{proof:hash(secret),until:now()+TEN});
    return {code,secret};
  }
  function authorize(account, code) {
    purge();
    if (!valid(account)) return 'inactive';
    const state = attempts.get(account) || {n:0,until:now()+60_000};
    attempts.set(account,state);
    if (++state.n > 6) return 'slow';
    const item = pairs.get(code);
    if (!item || item.account) return 'invalid';
    item.account = account;
    return 'ok';
  }
  // Synchronous mutation prevents races between simultaneous redemptions.
  function exchange({token,code,proof,old}) {
    const tv = code !== undefined;
    const map = tv ? pairs : links;
    const id = tv ? code : key(token);
    const item = map.get(id);
    if (!item || item.until <= now() || (tv && key(proof)!==item.proof)) return failure('expired');
    if (tv && !item.account) return {pending:true};
    const {account} = item;
    if (!valid(account)) return failure('inactive');
    clean.run(now());
    const renew = check(old)?.account === account;
    if (!renew && count.get(account).n >= 2) return failure('limit');
    const secret = random();
    if (renew) drop.run(key(old));
    add.run(hash(secret),account,now()+WEEK);
    map.delete(id);
    return {secret};
  }
  return {sync,check,issue,pair,authorize,exchange,remove,
    logout(secret){drop.run(key(secret))},close(){db.close()}};
}
