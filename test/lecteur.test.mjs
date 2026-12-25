import test from 'node:test';
import assert from 'node:assert/strict';
import {allowed} from '../worker/providers.mjs';
test('media must come from an explicit public edition',()=>{
  for (const url of ['https://archive.org@other.test/download/x','https://archive.org.other.test/download/x','http://archive.org/download/x','https://archive.org/metadata/secret','file:///tmp/video'])assert.equal(allowed(url),false);
  assert.ok(allowed('https://upload.wikimedia.org/wikipedia/commons/a/ab/file.webm'));
});
