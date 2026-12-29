import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const page=await readFile(new URL('../index.html',import.meta.url),'utf8');
const tv=page.match(/<section id="live"[\s\S]+?<\/section>/)?.[0];
test('TV directory is separate, metadata-only, and uses HTTPS publisher links',()=>{
  assert.ok(tv);
  const cards=[...tv.matchAll(/<article class="tv-card"[^>]*>([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length,42);
  assert.equal([...tv.matchAll(/<article class="tv-card" data-region="congo"/g)].length,2);
  assert.match(tv,/Télé 50/);assert.match(tv,/Maboke TV/);
  assert.match(tv,/Aucun flux n’est retransmis ici/);
  assert.doesNotMatch(tv,/<(?:iframe|video|audio)\b|\.m3u8\b|\.mpd\b/i);
  for(const card of cards){
    const url=card[1].match(/href="([^"]+)"/)?.[1];
    assert.equal(new URL(url.replaceAll('&amp;','&')).protocol,'https:');
    assert.match(card[1],/target="_blank" rel="noopener noreferrer"/);
  }
});
test('Canal+ links go to official RDC offers, not streams',()=>{
  const cards=[...tv.matchAll(/<article class="tv-card"[^>]*data-canal="true">([\s\S]*?)<\/article>/g)];
  assert.ok(cards.length>=10);
  for(const card of cards){assert.match(card[1],/https:\/\/www\.canalplus\.com\/cd\//);assert.match(card[1],/abonnement possible/);}
});
