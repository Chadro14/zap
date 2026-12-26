'use strict';
(function(){
const $=id=>document.getElementById(id);
function burnFragment(){
  const t=new URLSearchParams(location.hash.slice(1)).get('t');
  if(location.hash)history.replaceState(null,'','/');
  return t;
}
let logged=false,pairID=0,expires=0,clock,poll,sessionTimer,afterLogin=null,featured=null;
const saved=new Set();
const viewer=player(api,lost,()=>{},saved);
const explorer=createExplorer(api,lost,(row,button)=>viewer.open(row,button));
const titles={movie:'Films du moment',tv:'Séries à découvrir',anime:'Animes de la semaine'};
const visual=(row)=>row.poster||row.backdrop;
const parts=['movie','tv','anime'];
function say(s){$('status').textContent=s}
function element(tag,cls,text=''){const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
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

function mode(screen){
  cancel();
  if(!$('viewer').hidden)viewer.close();
  explorer.leave();
  for(const id of ['gate','home','library'])$(id).hidden=screen!==id;
  $('tools').hidden=screen!=='library';$('jump').hidden=screen!=='home';
  $('switch').hidden=screen!=='home';$('moreInfo').hidden=logged;
  $('switch').textContent=logged?'Explorer':'Accès Sayuri';
  window.scrollTo(0,0);
}
function gate(msg=''){
  mode('gate');say(msg);$('pair').focus({preventScroll:true});
}
function lost(){
  logged=false;clearInterval(sessionTimer);saved.clear();afterLogin=null;
  gate('Accès expiré. Demande un nouveau lien à Sayuri.');
}
function go(kind='movie',item=null){
  if(!logged){afterLogin={kind,item};gate();return}
  mode('library');
  const query=item?.kind==='anime'?item.title.replace(/ S[0-9]+( P[0-9]+)?$/,''):'';
  explorer.start(kind,query,item);
}
function home(){
  afterLogin=null;history.replaceState(null,'','/');mode('home');
}
$('switch').onclick=()=>go();
$('gateBack').onclick=home;$('brand').onclick=home;
$('moreInfo').onclick=()=>go();
$('feature').onclick=()=>go('movie',featured);
$('search').maxLength=96;
$('search').oninput=()=>explorer.input();
$('exit').onclick=async()=>{
  try{await api('/logout',{});logged=false;clearInterval(sessionTimer);saved.clear();home()}
  catch{$('exit').textContent='Réessayer'}
};
const labels={movie:'Film',tv:'Série',anime:'Anime'};
async function shelf(kind,box){
  const title=element('h2','',titles[kind]);
  const head=element('div','heading');
  const all=element('button','quiet','Explorer →');all.onclick=()=>go(kind);
  head.append(title,all);
  const track=element('div','strip');box.replaceChildren(head,track);
  track.append(element('p','omegaHelp','Chargement…'));
  try{
    const {items,stored}=await api('/trends?kind='+kind);
    if(stored)$('notice').textContent='Dernière sélection Omega disponible';
    track.textContent='';
    if(kind==='movie'){
      featured=items.find(x=>x.backdrop)||items[0];
      const art=$('artwork');art.onerror=()=>art.hidden=true;
      if(visual(featured))art.src=featured.backdrop||featured.poster;
      $('spotTitle').textContent=featured.title;
      $('spotMeta').textContent=['À la une',featured.year,'Film'].filter(Boolean).join('  ·  ');
      $('feature').textContent='Voir la fiche';
    }
    for(const item of items){
      const b=element('button','tile');
      const art=element('span','tileArt',item.title[0]);
      if(visual(item)){
        const img=element('img','');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
        img.onerror=()=>img.remove();img.src=visual(item);art.append(img);
      }
      b.append(art,element('span','caption',item.title),element('span','category',[labels[kind],item.year].filter(Boolean).join(' · ')));
      b.title=item.title;b.onclick=()=>go(kind,item);track.append(b);
    }
  }catch{
    const retry=element('button','quiet','Réessayer');
    retry.onclick=()=>shelf(kind,box);track.replaceChildren(retry);
  }
}
for(const b of $('jump').children){
  const kind=b.dataset.k;
  const box=element('section','shelf');$('sections').append(box);
  b.onclick=()=>{box.scrollIntoView({block:'start'});box.querySelector('button')?.focus({preventScroll:true})};
  shelf(kind,box);
}
async function check(){
  if(!logged)return;
  try{await api('/session')}catch(e){if(e.status===401 && logged)lost()}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
window.addEventListener('pageshow',check);
async function open(){
  await api('/session');logged=true;const choice=afterLogin;afterLogin=null;
  clearInterval(sessionTimer);sessionTimer=setInterval(check,30000);
  go(choice?.kind,choice?.item);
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
  const modal=!$('viewer').hidden;
  const current=document.activeElement;
  if((e.key==='Escape'||e.keyCode===10009||e.keyCode===461||(e.key==='Backspace'&&current!==$('search')))){
    e.preventDefault();
    if(modal)viewer.close();
    else if(explorer.active()&&!$('omegaDetail').hidden)explorer.back();
    else home();
    return;
  }
  if(current===$('screen'))return;
  if(e.key==='Enter'&&current===$('search')){e.preventDefault();explorer.submit();return}
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.key))return;
  if(e.key==='Tab'&&!modal)return;
  const horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight';
  if(horizontal&&(current===$('search')))return;
  const buttons=Array.from((modal?$('viewer'):document).querySelectorAll('button:not(:disabled),input,a[href]')).filter(b=>b.offsetWidth);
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
  const token=burnFragment(),view=new URLSearchParams(location.search).get('vue');
  const direct=!!token||['sayuri','explorer'].includes(view);
  if(direct)mode('gate');
  try{
    if(token)await api('/link',{token});
    if(direct)await open();else{
      await api('/session');logged=true;
      if(!$('home').hidden){$('switch').textContent='Explorer';$('moreInfo').hidden=true}
      clearInterval(sessionTimer);sessionTimer=setInterval(check,30000);
    }
  }catch(e){
    if(direct)gate(e.status===401?'':problem(e));
  }
}
window.addEventListener('hashchange',signIn);signIn();
})();
