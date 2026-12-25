import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context={window:{}};
runInNewContext(readFileSync(new URL('../navigation.js',import.meta.url),'utf8'),context);
const nav=context.window.ZapNavigation;
const rect=(x,y,w=100,h=80)=>({left:x,top:y,right:x+w,bottom:y+h});
test('Flèches TV : priorité à la ligne et à la colonne, limites sûres',()=>{
  const center=rect(160,100);
  const candidates=[{value:'left',rect:rect(0,100)},{value:'right',rect:rect(320,100)},{value:'up',rect:rect(160,0)},{value:'down',rect:rect(160,200)},{value:'diagonal',rect:rect(260,200)}];
  for(const dir of ['left','right','up','down'])assert.equal(nav.choose(center,candidates,dir),dir);
  assert.equal(nav.choose(rect(0,0),[{value:'right',rect:rect(180,0)}],'left'),null);
});
test('Événements du pavé directionnel, OK ancien, retour et saisie de recherche',()=>{
  let keydown,focused=[],clicked=false,back=false,prevented=false;
  function el(name,x,y,tag='BUTTON'){
    return {name,tagName:tag,tabIndex:0,disabled:false,closest:()=>null,getClientRects:()=>[rect(x,y)],getBoundingClientRect:()=>rect(x,y),focus:()=>focused.push(name),scrollIntoView(){},click(){clicked=true;}};
  }
  const a=el('a',0,0),b=el('b',160,0),input=el('query',0,100,'INPUT');
  const doc={activeElement:a,querySelector:()=>null,querySelectorAll:()=>[a,b,input],addEventListener:(name,handler)=>{assert.equal(name,'keydown');keydown=handler;}};
  nav.attach(doc,()=>{back=true;return true;});
  const send=(key,keyCode)=>{prevented=false;keydown({key,keyCode,preventDefault:()=>{prevented=true;}});};
  send('ArrowRight',39);assert.equal(focused.at(-1),'b');assert.equal(prevented,true);
  send('Unidentified',13);assert.equal(clicked,true);assert.equal(prevented,true);
  send('Unidentified',461);assert.equal(back,true);
  doc.activeElement=input;send('ArrowLeft',37);assert.equal(prevented,false);
});
