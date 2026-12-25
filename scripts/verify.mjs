import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {zapRecords}=await import(pathToFileURL(resolve(process.argv[2]||'../SAYURI-v2','src/zap-catalogue.mjs')));
import {listing,allowed} from '../worker/providers.mjs';
import assert from 'node:assert/strict';
const rows=zapRecords(),items=listing(rows);
assert.equal(items.length,293);
items.forEach((r,i)=>{
  assert.equal(+r.id,i+1);
  assert.ok(r.title && r.credit && !('entry' in r));
  assert.ok(/^https:\/\/(thumb.wikimedia.org|archive.org)\//.test(r.poster));
  const e=rows[i].entry;
  assert.ok(e.archive || e.file && e.sources.length || e.url && allowed(e.url));
});
console.log('ZAP · Collection Sayuri',items.length,'titres,',items.filter(x=>x.animation).length,'animations,',items.filter(x=>x.episode).length,'épisodes');
