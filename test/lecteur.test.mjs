import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import '../catalogue.js'

const code=readFileSync(new URL('../lecteur.js',import.meta.url),'utf8')
function fixture(){
  let events,interval
  const timers=new Map(), messages=[], failures=[]
  const document=new EventTarget()
  const context={
    setTimeout(fn,delay){timers.set(fn,delay);return fn},clearTimeout:fn=>timers.delete(fn),
    setInterval(fn){interval=fn;return fn},clearInterval(){interval=null},
    location:{origin:'https://zap.example'},document,AbortController,URL
  }
  const win=context.window=new EventTarget()
  win.YT={PlayerState:{BUFFERING:3,PLAYING:1,PAUSED:2,ENDED:0},Player:class{
    constructor(element,settings){events=settings.events}
    destroy(){}
  }}
  runInNewContext(code,context)
  const api=context.ZapPlayer
  const report=text=>messages.push(text)
  const fail=(...values)=>failures.push(values)
  const media=new EventTarget()
  media.remove=()=>{}
  const fire=()=>{for(const [fn] of timers){timers.delete(fn);fn()}}
  return {api,win,media,document,timers,report,fail,failures,fire,messages,
    watch:()=>api.monitor(report,fail),yt:()=>events,progress:()=>interval?.()}
}
const parts=id=>globalThis.zapCatalogue.find(w=>w.id===id).parts

test('Un secours correspond à cette partie uniquement et chaque lecteur est essayé une fois',()=>{
  const {api}=fixture()
  const [a,b]=parts('sprite-fright')[0].sources
  const tried=new Set([a.player])
  assert.equal(api.next([a,b],tried),b)
  for(const status of ['excluded','review','unavailable'])
    assert.equal(api.next([a,{...b,check:{status}}],tried),undefined)
  assert.equal(api.next([{...b,check:{status:'metadata',region:'excluded'}}],tried),undefined)
  tried.add(b.player)
  assert.equal(api.next([a,b],tried),undefined)
  const ep=parts('pepper')[1]
  assert.equal(api.next(ep.sources,new Set([ep.sources[0].player])),undefined)
})
test('Un lecteur prêt attend le clic, une pause volontaire annule le délai',()=>{
  const f=fixture(), m=f.watch()
  m.ready(); f.fire()
  assert.equal(f.failures.length,0)
  m.pending();m.pending()
  assert.deepEqual([...f.timers.values()],[15000])
  m.pause();f.fire()
  assert.equal(f.failures.length,0)
  m.pending();m.tick(1);f.fire()
  assert.equal(f.failures.length,0)
  assert.equal(f.messages.at(-1),'Lecture démarrée.')
})
test('Aucune bascule en arrière-plan ni après changement de fiche',()=>{
  const f=fixture(),m=f.watch()
  m.ready();m.pending()
  f.document.hidden=true; f.document.dispatchEvent(new Event('visibilitychange'));f.fire()
  assert.equal(f.failures.length,0)
  f.document.hidden=false; f.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(f.timers.size,1)
  m.stop();f.fire();m.error('tardif')
  assert.equal(f.failures.length,0)
})
test('Un délai dépassé produit un seul échec même si une erreur suit',()=>{
  const f=fixture(),m=f.watch()
  m.pending();m.tick(0);f.fire();m.error('erreur tardive')
  assert.deepEqual(f.failures,[['La vidéo ne démarre pas.',true]])
  const g=fixture()
  g.watch();g.fire()
  assert.equal(g.failures[0][1],false)
})
test('API officielle YouTube, identification, progression et nettoyage du lecteur',async()=>{
  const f=fixture()
  const close=f.api.mount(f.media,parts('titans')[0].sources[0],f.report,f.fail)
  const url=new URL(f.media.src)
  assert.equal(url.searchParams.get('origin'),'https://zap.example')
  assert.equal(url.searchParams.get('enablejsapi'),'1')
  await Promise.resolve()
  const e=f.yt(),target={getCurrentTime:()=>0}
  e.onReady({target})
  e.onStateChange({data:3,target})
  assert.equal(f.timers.size,1)
  target.getCurrentTime=()=>0.8
  f.progress();f.fire()
  assert.equal(f.messages.at(-1),'Lecture démarrée.')
  close();e.onError({data:101})
  assert.equal(f.failures.length,0)
})
test('YouTube signale le refus d’intégration et les erreurs, sans boucle',async()=>{
  for(const data of [2,5,100,101,150,153]){
    const f=fixture()
    const stop=f.api.mount(f.media,parts('titans')[0].sources[0],f.report,f.fail)
    await Promise.resolve()
    f.yt().onError({data});f.fire()
    assert.equal(f.failures.length,1)
    assert.ok(f.failures[0][0].includes(String(data)))
    stop()
  }
})
test('Une autorisation de lecture automatique refusée attend le clic',async()=>{
  const f=fixture()
  const stop=f.api.mount(f.media,parts('titans')[0].sources[0],f.report,f.fail,true)
  await Promise.resolve()
  const events=f.yt()
  events.onReady({target:{playVideo(){}}})
  events.onAutoplayBlocked();f.fire()
  assert.deepEqual(f.failures,[])
  stop()
})
test('Messages PeerTube limités à la bonne fenêtre et au bon domaine',()=>{
  const f=fixture(),s=parts('ada')[0].sources[0]
  f.media.contentWindow={}
  const stop=f.api.mount(f.media,s,f.report,f.fail)
  function send(origin,source,method,params){
    const msg=Object.assign(new Event('message'),{source,origin,data:JSON.stringify({method:'peertube::'+method,params})})
    f.win.dispatchEvent(msg)
  }
  send('https://autre.example',f.media.contentWindow,'error')
  send('https://media.fsfe.org',{},'error')
  send('https://media.fsfe.org',f.media.contentWindow,'ready',true)
  send('https://media.fsfe.org',f.media.contentWindow,'playbackStatusUpdate',{playbackState:'playing',position:1})
  assert.equal(f.messages.at(-1),'Lecture démarrée.')
  stop();f.fire()
  assert.equal(f.failures.length,0)
})
