import test from 'node:test'
import assert from 'node:assert/strict'
import {route} from '../worker/index.mjs'
import {checkSource,identify,inspect,regionCD} from '../worker/providers.mjs'
const origin='https://zap.example'
const works=globalThis.zapCatalogue
const sources=works.flatMap(t=>t.parts.flatMap(p=>p.sources))
const source=p=>sources.find(s=>s.provider===p)
const yt=source('youtube'),pt=source('peertube'),wm=source('wikimedia')
const read=(path,network,cache)=>route(new Request(origin+path),{},network,cache)
const metadata=async()=>Response.json({title:'Exemple',html:'<iframe src="'+yt.player+'"></iframe>'})
test('Catalogue, recherche, filtres et statistiques',async()=>{
  const raw=await read('/api/catalogue')
  assert.equal(raw.status,200)
  assert.deepEqual((await raw.json()).items,works)
  const stats=await (await read('/api/stats')).json()
  assert.equal(stats.links,117)
  assert.deepEqual(stats.providers,{youtube:66,peertube:50,wikimedia:1})
  assert.equal(stats.sampledFrench,31)
  assert.equal(stats.verifiedPlaybackCD,0)
  assert.equal(stats.newTitles,26)
  assert.equal(stats.withAlternative,13)
  assert.equal(stats.parts,104)
  assert.equal(stats.youtubePlayer,'iframe-api')
  for (const [filter,count] of [['audio=fr',31],['source=wikimedia',1],['q=cites',1],['format=serie',2],['source=youtube&audio=fr',1],['source=peertube&format=film',11]]){
    assert.equal((await (await read('/api/catalogue?'+filter)).json()).count,count)
  }
  assert.equal((await read('/api/catalogue?format=bogus')).status,400)
  assert.equal((await read('/api/catalogue?q='+'a'.repeat(105))).status,400)
  assert.equal((await read('/api/health')).status,200)
})
test('Aucun relais de vidéo, aucune écriture, aucune requête arbitraire',async()=>{
  let calls=0
  for (const path of ['/api/stream','/api/url?url=https://example.org','/api/titres/titans/parties/0','/api/titres/titans/parties/26','/api/titres/ada/parties/1.mp4','/api/titres/ada/parties/1?url=https://example.org']) {
    assert.ok((await read(path,async()=>{calls++})).status>=400)
  }
  const post=await route(new Request(origin+'/api/catalogue',{method:'POST'}))
  assert.equal(post.status,405)
  assert.equal(post.headers.get('Allow'),'GET, HEAD')
  const head=await route(new Request(origin+'/api/titres/ada/parties/1',{method:'HEAD'}),{},async()=>{calls++})
  assert.equal(await head.text(),'')
  assert.equal(calls,0)
})
test('Toutes les sources sont fixes et HTTPS',()=>{
  for(const s of sources)assert.ok(identify(s))
  assert.throws(()=>identify({...pt,url:'http://localhost/'}))
  assert.throws(()=>identify({...pt,player:'https://example.org/videos/embed/abc'}))
  assert.throws(()=>identify({...yt,player:'https://youtube.com.evil.invalid/'}))
  assert.throws(()=>identify({...wm,player:'https://www.example.org/a.webm'}))
})
test('La fiche YouTube sans clé ne promet ni région ni visionnage',async()=>{
  const result=await inspect(yt,null,async(url,init)=>{
    assert.equal(url,'https://www.youtube.com/oembed?url='+yt.url+'&format=json')
    assert.equal(init.redirect,'manual')
    return metadata()
  })
  assert.deepEqual(result,{status:'metadata',via:'oembed',region:'unknown'})
})
test('Le contrôle CD tient compte des vidéos privées, des régions et des changements',async()=>{
  assert.equal(regionCD({allowed:['CG']}),'excluded')
  assert.equal(regionCD({allowed:[]}),'excluded')
  assert.equal(regionCD({allowed:['CD']}),'listed')
  assert.equal(regionCD({blocked:['CD']}),'excluded')
  assert.equal(regionCD(),'unrestricted')
  const item={id:identify(yt),status:{privacyStatus:'public',embeddable:true},
    contentDetails:{regionRestriction:{blocked:['CD']},duration:'PT'+yt.seconds+'S'}}
  const fake=async()=>Response.json({items:[item]})
  assert.equal((await inspect(yt,'mock',fake)).status,'excluded')
  item.contentDetails.regionRestriction={allowed:['CD']}
  assert.equal((await inspect(yt,'mock',fake)).status,'metadata')
  item.status.embeddable=false
  assert.equal((await inspect(yt,'mock',fake)).status,'unavailable')
  item.status.embeddable=true
  item.contentDetails.duration='PT2S'
  assert.equal((await inspect(yt,'mock',fake)).status,'review')
  const fail=await checkSource(yt,{YOUTUBE_API_KEY:'not-a-real-key'},origin,async url=>{throw Error(url)})
  assert.ok(!JSON.stringify(fail).includes('not-a-real-key'))
})
test('PeerTube écarte les films privés et ignore les liens de téléchargement',async()=>{
  const video={uuid:identify(pt),duration:pt.seconds,privacy:{id:1},files:['secret-media'],embedPath:new URL(pt.player).pathname}
  const fake=async url=>{
    assert.equal(url,new URL(pt.url).origin+'/api/v1/videos/'+video.uuid)
    return Response.json(video)
  }
  const good=await inspect(pt,null,fake)
  assert.equal(good.status,'metadata')
  assert.ok(!JSON.stringify(good).includes('secret-media'))
  video.privacy.id=3
  assert.equal((await inspect(pt,null,fake)).status,'unavailable')
  video.privacy.id=1
  video.duration=70
  assert.equal((await inspect(pt,null,fake)).status,'review')
})
test('Deux sources pour Ada et panne isolée de Commons',async()=>{
  const both=await read('/api/titres/ada/parties/1',async url=>{
    if(new URL(url).hostname==='commons.wikimedia.org')return new Response('',{status:503})
    const a=works.find(t=>t.id==='ada').parts[0].sources[0]
    return Response.json({uuid:identify(a),duration:a.seconds,privacy:{id:1}})
  })
  const value=await both.json()
  assert.deepEqual(value.sources.map(s=>s.check.status),['metadata','unknown'])
  assert.equal(value.sources[1].player,wm.player)
  const success=await inspect(wm,null,async u=>{
    assert.equal(new URL(u).hostname,'commons.wikimedia.org')
    return Response.json({query:{pages:{42:{videoinfo:[{url:wm.player,duration:wm.seconds}]}}}})
  })
  assert.equal(success.status,'metadata')
})
test('Cache uniquement JSON, réutilisé entre consultations',async()=>{
  const entries=new Map()
  let calls=0
  const cache={match:r=>entries.get(r.url)?.clone(),put:(r,v)=>entries.set(r.url,v)}
  const load=()=>checkSource(yt,{},origin,async()=>{calls++;return metadata()},cache)
  const results=await Promise.all([load(),load(),load()])
  assert.deepEqual(await load(),results[0])
  assert.equal(calls,1)
  const record=[...entries.values()][0]
  assert.match(record.headers.get('content-type'),/application\/json/)
  assert.deepEqual(Object.keys(await record.json()).sort(),['at','region','status','via'])
})
test('Refus du binaire, des redirections, des réponses excessives et des erreurs réseau',async()=>{
  for(const res of [new Response('data',{headers:{'Content-Type':'video/webm'}}),
    Response.redirect('https://example.org'),new Response('x'.repeat(400000),{headers:{'Content-Type':'application/json'}}),
    new Response(null,{status:429})]){
    const r=await checkSource(yt,{},origin,async()=>res)
    assert.equal(r.status,'unknown')
  }
  assert.equal((await inspect(yt,null,async()=>new Response(null,{status:410}))).status,'unavailable')
})
test('Les 69 fiches restent consultables sans appel externe au chargement',async()=>{
  let calls=0
  for(const w of works){
    const remote=await read('/api/titres/'+w.id,()=>{calls++})
    assert.deepEqual(await remote.json(),w)
  }
  assert.equal(calls,0)
})

test('L’édition autonome sert uniquement Zap et les API attendues',async()=>{
  const {readFile} = await import('node:fs/promises')
  const {default:worker} = await import('../cloudflare/worker.js')
  const call=async path=>worker.fetch(new Request(origin+path),{})
  for(const file of ['index.html','style.css','zap.js','lecteur.js']){
    const response=await call(file==='index.html'?'/':'/'+file)
    assert.equal(response.status,200)
    assert.equal(await response.text(),await readFile(new URL('../'+file,import.meta.url),'utf8'))
  }
  assert.equal((await call('/catalogue.js')).status,200)
  assert.equal((await call('/worker/index.mjs')).status,404)
  assert.equal((await call('/film.mp4')).status,404)
  assert.deepEqual((await (await call('/api/catalogue')).json()).items,works)
  assert.equal((await call('/api/stats')).status,200)
  assert.equal((await call('/api/stream')).status,404)
})
