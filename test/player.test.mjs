import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const code=readFileSync(new URL('../lecteur.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const row={title:'Exemple',external:{version:'VF',kind:'tv',id:'42',season:1,episode:3}};
const reply={path:'/embed/serie/42?sa=1&epi=3'};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

// Keep these tests offline. Browser SOP means a blank cross-origin frame can fire load.
function setup(api=async()=>reply){
  const timers=new Set(),els={};
  const document={
    body:{classList:{add(){},remove(){}}},
    querySelector:()=>({setAttribute(){},removeAttribute(){}}),
    createElement:()=>({
      focus(){document.activeElement=this},
      setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
      set textContent(t){this.value=t;this.firstElementChild=null},get textContent(){return this.value},
      append(el){assert.ok(!this.firstElementChild);this.firstElementChild=el},
      pause(){},load(){},play(){},addEventListener(){}
    }),
    getElementById(id){
      assert.ok(html.includes('id="'+id+'"'),id);
      return els[id]??=document.createElement();
    }
  };
  const ui=runInNewContext(code+'\nplayer',{
    document,setTimeout:f=>{timers.add(f);return f},clearTimeout:f=>timers.delete(f)
  })(api,()=>ui.close());
  return {ui,els,document,timers,frame:()=>els.externalScreen.firstElementChild};
}

test('Player · blank frame stays recoverable and restart revalidates the same episode',async()=>{
  const calls=[];
  const {ui,els,frame,document}=setup(async(...args)=>{calls.push(args);return reply});
  ui.open(row);await tick();
  const old=frame();
  old.onload();
  assert.match(els.note.textContent,/Serveurs → VF → Uqload/);
  assert.equal(els.frameHelp.hidden,false);
  els.frameHelp.onclick();assert.equal(els.sourceHelp.hidden,false);
  assert.equal(els.frameHelp['aria-expanded'],'true');
  const pending=els.restartFrame.onclick();assert.ok(!frame());
  await pending;
  assert.deepEqual(calls,Array(2).fill(['frembedPlayer',null,row.external]));
  assert.notEqual(frame(),old);assert.equal(frame().src,'https://frembed.blog'+reply.path);
  assert.equal(frame().sandbox,'allow-scripts allow-same-origin allow-presentation');
  assert.equal(frame().referrerPolicy,'no-referrer');
  old.onerror();old.onload();
  assert.equal(els.externalScreen['aria-busy'],'true');
  assert.equal(els.sourceHelp.hidden,false);
  assert.equal(document.activeElement,els.play);
  ui.close();assert.ok(!frame());assert.equal(els.sourceHelp.hidden,true);
});

test('Player · timeout offers help without stopping a slowly loading video, error clears it',async()=>{
  const {ui,els,frame,timers,document}=setup();
  ui.open({...row,external:{...row.external,version:'VOSTFR'}});await tick();
  const before=frame();
  assert.equal(timers.size,1);
  for(const f of timers)f();
  assert.equal(frame(),before);assert.equal(els.sourceHelp.hidden,false);
  assert.doesNotMatch(els.sourcePath.textContent,/VF/);
  before.onerror();assert.ok(!frame());assert.equal(els.externalScreen.hidden,true);
  assert.equal(document.activeElement,els.retry);assert.equal(timers.size,0);
  await els.retry.onclick();assert.equal(frame().src,before.src);
  frame().onload();assert.equal(timers.size,0);
  ui.close();
});

test('Player · no new frame after a closed, revoked or mismatched restart',async()=>{
  for(const reason of ['closed','revoked','wrong']){
    const pending=Promise.withResolvers();
    let i=0;
    const {ui,els,frame}=setup(()=>++i===1?reply:pending.promise);
    ui.open(row);await tick();
    const retry=els.retry.onclick();
    if(reason==='closed')ui.close();
    if(reason==='revoked')pending.reject({status:401});
    else pending.resolve(reason==='wrong'?{path:reply.path+'9'}:reply);
    await retry;
    assert.ok(!frame());assert.equal(els.frameHelp.hidden,true);
    if(reason!=='wrong')assert.equal(els.viewer.hidden,true);
    else assert.equal(els.retry.hidden,false);
  }
});

test('Player · native video gets no external controls or delayed frame messages',async()=>{
  const {ui,els,frame}=setup(op=>op==='play'?{url:'https://example.test/direct.mp4',credit:'Test'}:reply);
  ui.open(row);await tick();
  const old=frame();
  ui.close();ui.open({title:'Local',kind:'movie',id:'100'});await tick();
  els.screen.oncanplay();const note=els.note.textContent;
  old.onerror();old.onload();
  assert.equal(els.note.textContent,note);assert.equal(els.screen.hidden,false);
  assert.ok(!frame());assert.equal(els.sourceHelp.hidden,true);assert.equal(els.frameHelp.hidden,true);
  ui.close();
});

test('6.5 · external VOSTFR guide and native transport controls stay independent',async()=>{
  const {ui,els,frame,document}=setup(op=>op==='play'?{url:'https://example.test/direct.mp4',credit:'Test'}:reply);
  ui.open({title:'Animé',external:{...row.external,kind:'anime',format:'tv',version:'VOSTFR'}});await tick();
  frame().onload();assert.match(els.note.textContent,/VOSTFR → Uqload/);
  assert.equal(els.play.disabled,false);els.play.onclick();assert.equal(document.activeElement,frame());
  for(const id of ['playerTime','forward','rewind'])assert.equal(els[id].hidden,true);
  let full=0;frame().requestFullscreen=()=>full++;els.full.onclick();assert.equal(full,1);
  ui.close();ui.open({title:'Local',kind:'movie',id:'123'});await tick();
  els.screen.duration=30;els.screen.currentTime=12;els.screen.oncanplay();
  for(const id of ['playerTime','forward','rewind'])assert.equal(els[id].hidden,false);
  els.forward.onclick();assert.equal(els.screen.currentTime,22);
  els.rewind.onclick();assert.equal(els.screen.currentTime,12);
  assert.equal(els.playerTime.textContent,'0:12 / 0:30');
  ui.close();
});
