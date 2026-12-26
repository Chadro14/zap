import test from 'node:test';
import assert from 'node:assert/strict';
import {createXelbox} from '../worker/index.mjs';
test('Public trends survive outages with metadata only',async()=>{
  const handle=createXelbox({omega:{async search(){throw Error('offline')}}});
  const get=q=>handle(new Request('https://xelbox.test/api/xelbox?op=trends&kind='+q));
  for(const kind of ['movie','tv','anime']){
    const result=await (await get(kind)).json();
    assert.ok(result.stored&&result.items.length>0);
    assert.ok(result.items.every(r=>r.kind===kind&&r.title));
    assert.doesNotMatch(JSON.stringify(result),/youtube|heiwa|streams|token=|embed_/i);
  }
  assert.equal((await get('movie&q=extra')).status,400);
});
