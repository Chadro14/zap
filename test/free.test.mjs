import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const list=JSON.parse(readFileSync(new URL('../free.json',import.meta.url)));
test('public releases have unique IDs, publisher credits and coherent episode variants',()=>{
  const ids=new Set(),titles=new Set(),episodes=new Set(),editions=new Set();
  for(const item of list){
    assert.match(item.key,/^[a-z0-9-]+$/);
    assert.ok(!titles.has(item.key));titles.add(item.key);
    assert.ok(item.title && item.genre && item.videos.length);
    assert.ok(['anime','film'].includes(item.type));
    for(const v of item.videos){
      assert.match(v.id,/^[a-zA-Z0-9_-]{11}$/);
      assert.ok(!ids.has(v.id));ids.add(v.id);
      assert.ok(v.channel && v.languages.length);
      assert.match(v.published,/^20\d\d-\d\d-\d\d$/);
      const key=[item.key,v.season,v.ep].join('/');
      if(item.type==='anime'){
        assert.ok(v.ep>=1 && v.season>=1 && item.year);
        assert.ok(['ADN - Animation Digital Network','Crunchyroll FR'].includes(v.channel));
        episodes.add(key);
      }else assert.ok(!v.ep && !v.season);
      for(const lang of v.languages){
        assert.ok(['VF','VOSTFR','VO'].includes(lang));
        assert.ok(!editions.has(key+lang));editions.add(key+lang);
      }
    }
  }
  assert.ok(episodes.size>=65 && list.filter(x=>x.type==='film').length>=20);
  assert.equal(list[0].key,'blue-lock');
  assert.deepEqual(list[0].videos.slice(0,2).map(x=>[x.ep,...x.languages]),[[1,'VF'],[1,'VOSTFR']]);
});
