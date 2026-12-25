import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const works=runInNewContext(read('catalogue.js')+'\nglobalThis.zapCatalogue')
const find=id=>works.find(t=>t.id===id)
const sources=works.flatMap(t=>t.parts.flatMap(p=>p.sources))
const french=w=>w.parts.every(p=>p.sources.some(s=>Number.isInteger(s.audioAt)))
test('Pas de doublon de fiche ou de source',()=>{
  assert.equal(works.length,69)
  assert.equal(new Set(works.map(w=>w.id)).size,works.length)
  assert.equal(new Set(sources.map(s=>s.player)).size,sources.length)
  assert.equal(find('bouh').parts[0].sources.length,2)
  assert.equal(find('ada').parts[0].sources.length,2)
  assert.equal(works.filter(w=>w.nouveau).length,26)
  assert.equal(works.flatMap(w=>w.parts).length,104)
  assert.equal(works.flatMap(w=>w.parts).filter(p=>p.sources.length>1).length,13)
  for (const part of works.flatMap(w=>w.parts)){
    assert.equal(new Set(part.sources.map(s=>new URL(s.player).hostname)).size,part.sources.length)
    for (const s of part.sources)assert.ok(Math.abs(s.seconds-part.sources[0].seconds)<=2)
  }
})
test('Les épisodes et les intégrales restent distincts',()=>{
  assert.equal(find('titans').parts.length,25)
  assert.equal(find('cites-or').parts.length,2)
  assert.equal(find('share-alike').parts.length,9)
  assert.equal(find('pepper').parts.length,3)
  assert.equal(find('noob').parts.length,1)
  assert.equal(works.filter(w=>w.format==='serie').length,2)
})
test('Seuls les extraits effectivement écoutés portent un repère audio',()=>{
  assert.equal(works.filter(french).length,31)
  assert.ok(!sources.some(s=>s.provider==='youtube'&&s.audioAt!=null))
  assert.ok(find('ireams').note.includes('multilingue'))
  for(const id of ['ireams','bouh','martiens','plaine'])assert.ok(french(find(id)))
  for(const s of sources)if(s.audioAt!=null)assert.ok(s.audioAt>=0&&s.audioAt<s.seconds)
})
test('Lecteurs d’origine et hôtes autorisés',()=>{
  const html=read('index.html')
  assert.ok(!html.includes('https://www.youtube.com')&&!html.includes('catalogue.js'))
  for(const w of works){
    assert.ok(w.parts.length && w.title)
    assert.equal(new URL(w.pic).protocol,'https:')
  }
  for(const s of sources){
    const u=new URL(s.player)
    assert.equal(u.protocol,'https:')

    if(s.provider==='youtube')assert.match(s.player,/^https:\/\/www\.youtube\.com\/embed\/[\w-]{11}$/)
    else if(s.provider==='peertube'){
      assert.equal(u.origin,new URL(s.url).origin)
      assert.equal(u.searchParams.get('p2p'),'0')
      assert.equal(u.searchParams.get('autoplay'),'0')
    }
    else assert.equal(u.hostname,'upload.wikimedia.org')
  }
})
test('Aucun fichier vidéo et aucune clé dans le site statique',()=>{
  const files=readdirSync(new URL('.',import.meta.url))
  assert.ok(!files.some(f=>/\.(mp4|mkv|webm|m3u8|ts|mov|ogg|avi|env)$/i.test(f)))
  assert.ok(!/\bAIza[\w-]{30,}|github_pat_|\bsk_live_/.test(read('catalogue.js')+read('zap.js')+read('lecteur.js')))
})
