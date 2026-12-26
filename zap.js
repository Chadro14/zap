'use strict';
(function(){
const $=id=>document.getElementById(id);
function burnFragment(){
  const t=new URLSearchParams(location.hash.slice(1)).get('t');
  if(location.hash)history.replaceState(null,'','/');
  return t;
}
let items=[],matches=[],category=0,pageSize=24,shown=0,pairID=0,expires=0,clock,poll,sessionTimer,logged=false;
const saved=new Set();
const discovery=createDiscovery();
const partner=createPartnerView(api,lost);
const explorer=createExplorer(api,lost,partner,(localId,b)=>{
  const row=items.find(x=>x.id===localId);
  if(row)viewer.open(row,b);
});
function mode(publicView){
  $('switch').hidden=false;
  $('switch').textContent=publicView?(logged?'Ma collection':'Accès Sayuri'):'Accès gratuit';
  if(publicView){explorer.leave();partner.local();cancel();discovery.show()}
  else discovery.hide();
}
$('switch').onclick=()=>{
  const next=!discovery.visible();
  history.replaceState(null,'',next?'/?vue=gratuit':'/?vue=sayuri');
  mode(next);
  if(!next){
    window.scrollTo(0,0);
    (logged?$('tabs').firstChild:$('pair')).focus({preventScroll:true});
  }
};
const norm=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const tabs=[['Tout',()=>true],['Films',x=>!x.episode],['Animes',x=>x.animation],['Japon',x=>x.japan],['Épisodes',x=>x.episode],['40 min et +',x=>x.seconds>=2400],['Ma liste',x=>saved.has(x.id)]];
function say(s){$('status').textContent=s}
function el(name,cls,str){const e=document.createElement(name);e.className=cls;if(str)e.textContent=str;return e}
async function api(path,data){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),31000);
  try {
    const options={cache:'no-store',credentials:'same-origin',signal:controller.signal};
    if(data){options.method='POST';options.headers={'Content-Type':'application/json'};options.body=JSON.stringify(data)}
    const res=await fetch('/api'+path,options);
    const result=await res.json();
    if(!res.ok){const err=new Error(result.error);err.status=res.status;throw err}
    return result;
  }finally{clearTimeout(timer)}
}
function cancel(){
  ++pairID;clearInterval(clock);clearTimeout(poll);
  $('code').textContent='';$('pending').hidden=true;$('login').hidden=false;$('pair').disabled=false;
}
function gate(msg,showFree=false){
  explorer.configure(false);
  partner.configure(false);
  cancel();logged=false;clearInterval(sessionTimer);
  if(!$('viewer').hidden)viewer.close();
  $('gate').hidden=false;$('library').hidden=true;$('identity').hidden=false;$('tools').hidden=true;
  $('grid').textContent='';$('search').value='';$('credit').textContent='';$('film').textContent='';
  items=[];matches=[];category=0;saved.clear();say(msg);mode(showFree);if(!showFree)$('pair').focus({preventScroll:true});
}
function lost(){
  if(discovery.visible()){
    explorer.configure(false);partner.configure(false);clearInterval(sessionTimer);logged=false;
    $('library').hidden=true;$('tools').hidden=true;$('identity').hidden=false;
    $('grid').textContent='';$('search').value='';$('gate').hidden=false;
    items=[];matches=[];category=0;saved.clear();
    say('Accès expiré. Demande un nouveau lien avec .netflix 5.');
    $('switch').textContent='Accès Sayuri';
  }else gate('Accès expiré. Demande un nouveau lien avec .netflix 5.')
}
function bookmark(id){
  if(saved.has(id))saved.delete(id);else saved.add(id);
  try{sessionStorage.setItem('zap-favs',JSON.stringify([...saved]))}catch{}
  if(category===tabs.length-1)render();
}
const viewer=player(api,lost,bookmark,saved);
function duration(s){return s<60?s+' s':Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function append(){
  const more=matches.slice(shown,shown+pageSize);
  const nodes=document.createDocumentFragment();
  for(const row of more){
    const btn=el('button','card'),art=el('span','cover'),img=el('img','');
    img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
    img.onerror=()=>{img.hidden=true};img.src=row.poster;
    art.append(img,el('b','','N° '+row.code));
    if(row.seconds)art.append(el('em','',duration(row.seconds)));
    const tag=row.subtitle || (row.japan?'Animation japonaise':row.episode?'Épisode':row.animation?'Animation':row.seconds&&row.seconds<2400?'Court métrage':'Film');
    btn.append(art,el('span','caption',row.title),el('span','category',tag));
    btn.title=row.title;btn.onclick=()=>viewer.open(row,btn);nodes.append(btn);
  }
  $('grid').append(nodes);shown+=more.length;$('more').hidden=shown===matches.length;
}
function render(){
  const term=norm($('search').value);
  const words=term.split(/\s+/);
  matches=items.filter(x=>tabs[category][1](x) && (x.id===term || words.every(w=>x.key.includes(w))));
  if(/^\d+$/.test(term))matches.sort((a,b)=>Number(+b.id===+term)-Number(+a.id===+term));
  $('section').textContent=term?'Résultats':category?tabs[category][0]:'À découvrir';
  $('count').textContent=matches.length+(matches.length===1?' titre':' titres');
  $('grid').textContent='';shown=0;$('empty').hidden=!!matches.length;
  Array.from($('tabs').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===category)));
  append();
}
tabs.forEach(([label],i)=>{
  const button=el('button','',label);
  button.onclick=()=>{category=i;render()};$('tabs').append(button);
});
$('more').onclick=()=>{const index=shown;append();$('grid').children[index].focus()};
$('search').oninput=()=>explorer.active()?explorer.input():partner.active()?partner.search():render();
$('brand').onclick=()=>{if(discovery.visible()){discovery.reset();return}if(logged){explorer.leave();partner.local();category=0;$('search').value='';render();window.scrollTo(0,0)}else $('pair').focus()};
$('exit').onclick=async()=>{
  try{await api('/logout',{});try{sessionStorage.removeItem('zap-favs')}catch{}gate('Tu es déconnecté.')}
  catch{ $('exit').textContent='Réessayer' }
};
async function check(){
  if(!logged)return;
  try{await api('/session')}catch(e){if(e.status===401 && logged)lost()}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
window.addEventListener('pageshow',check);
async function open(showFree=false){
  const result=await api('/catalogue');
  cancel();explorer.leave();partner.configure(result.heiwa);explorer.configure(result.omega,result.heiwa);items=result.items;logged=true;
  try{JSON.parse(sessionStorage.getItem('zap-favs')||'[]').forEach(x=>saved.add(x))}catch{}
  for(const x of items)x.key=norm([x.code,x.title,x.subtitle,x.credit,...x.aliases].join(' '));
  $('gate').hidden=true;$('library').hidden=false;$('identity').hidden=true;$('tools').hidden=false;
  render();mode(showFree);
  if(!showFree){
    if(result.omega&&new URLSearchParams(location.search).get('vue')==='explorer'){
      $('omegaSource').click();$('omegaSource').focus({preventScroll:true});
    }else $('tabs').firstChild.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  clearInterval(sessionTimer);sessionTimer=setInterval(check,30000);
}
function problem(e){
  if(e.message==='limit')return 'Deux écrans déjà connectés. Déconnecte un appareil ou envoie .zap reset puis demande un nouveau lien.';
  if(e.status===429)return 'Trop de tentatives. Réessaie dans une minute.';
  if(e.status===403)return 'Code ou lien expiré, déjà utilisé ou invalide. Demande un nouvel accès.';
  if(e.status===401)return 'Aucune session active. Si tu viens de valider ton écran, autorise les cookies sur cet appareil.';
  return 'Connexion momentanément indisponible. Réessaie.';
}
$('cancel').onclick=()=>{cancel();say('');$('pair').focus()};
$('pair').onclick=async()=>{
  const id=++pairID;$('pair').disabled=true;say('Préparation du code…');
  try{
    const {code,expiresIn}=await api('/pair',{});
    if(id!==pairID)return;
    expires=Date.now()+expiresIn*1000;
    $('login').hidden=true;$('pending').hidden=false;
    $('code').textContent='.zap '+code.slice(0,4)+' '+code.slice(4);say('');$('cancel').focus();
    function tick(){
      const t=Math.ceil((expires-Date.now())/1000);
      if(t<=0){gate('Code expiré. Affiche un nouveau code.');return}
      $('clock').textContent='En attente de validation · '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
    }
    tick();clock=setInterval(tick,1000);
    async function claim(){
      if(id!==pairID)return;
      try{
        const res=await api('/claim',{code});
        if(id!==pairID)return;
        if(res.ok){await open();return}
      }catch(e){if(e.status && id===pairID){gate(problem(e));return}}
      if(id===pairID)poll=setTimeout(claim,4500);
    }
    poll=setTimeout(claim,3500);
  }catch(e){gate(problem(e))}
};
document.addEventListener('keydown',e=>{
  const heiwa=partner.isOpen(),free=discovery.isOpen(),modal=heiwa||free||!$('viewer').hidden;
  if(modal && (e.key==='Escape'||e.key==='Backspace'||e.keyCode===10009||e.keyCode===461)){e.preventDefault();if(heiwa)partner.close();else if(free)discovery.close();else viewer.close();return}
  const current=document.activeElement;
  if(!modal&&explorer.active()&&!$('omegaDetail').hidden&&current!==$('search')&&
    (e.key==='Escape'||e.key==='Backspace'||e.keyCode===10009||e.keyCode===461)){
    e.preventDefault();explorer.back();return;
  }
  if(current===$('screen'))return;
  if(e.key==='Enter' && current===$('find')){e.preventDefault();$('shelves').querySelector('button')?.focus();return}
  if(e.key==='Enter' && current===$('search')){e.preventDefault();if(explorer.active())explorer.submit();else if(partner.active())partner.focus();else if($('grid').firstChild)$('grid').firstChild.focus();return}
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.key))return;
  if(e.key==='Tab'&&!modal)return;
  const horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight';
  if(horizontal&&(current===$('search')||current===$('find')))return;
  const buttons=Array.from((heiwa?$('heiwaCinema'):free?$('cinema'):modal?$('viewer'):document).querySelectorAll('button:not(:disabled),input,a[href],iframe')).filter(b=>b.offsetWidth);
  if(!buttons.length)return;
  e.preventDefault();
  if(e.key==='Tab'){buttons[(buttons.indexOf(current)+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return}
  const dir=['ArrowUp','ArrowLeft'].includes(e.key)?-1:1;
  const center=b=>{const r=b.getBoundingClientRect();return horizontal?[r.x+r.width/2,r.y+r.height/2]:[r.y+r.height/2,r.x+r.width/2]};
  const [x,y]=center(current);
  let next,score=Infinity;
  for(const b of buttons){
    const [u,v]=center(b),dist=(u-x)*dir,off=Math.abs(v-y);
    if(dist<5)continue;
    const value=dist+off*2.5;
    if(value<score){score=value;next=b}
  }
  if(next)next.focus();
});
async function signIn(){
  const token=burnFragment();
  const q=new URLSearchParams(location.search);
  if(token){explorer.leave();partner.local();cancel();discovery.hide()}
  const personal=token||['sayuri','explorer'].includes(q.get('vue'));
  try{if(token)await api('/link',{token});await open(!personal)}
  catch(e){gate(e.status===401&&!token?'':problem(e),!personal)}
}
window.addEventListener('hashchange',signIn);
signIn();
})();
