'use strict';
(function(){
const $=id=>document.getElementById(id);
const intro=$('intro');
let introTimer, introActive=false;
function closeIntro(){
  if(!introActive)return;
  clearTimeout(introTimer);introActive=false;intro.hidden=true;
  document.body.classList.remove('intro-open');
  document.querySelector('header').removeAttribute('inert');
  document.querySelector('main').removeAttribute('inert');
  if(document.activeElement===$('skipIntro'))$('brand').focus({preventScroll:true});
}
function showIntro(){
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  try{if(sessionStorage.getItem('xelbox.intro.v2'))return;sessionStorage.setItem('xelbox.intro.v2','1')}catch{}
  introActive=true;intro.hidden=false;document.body.classList.add('intro-open');
  document.querySelector('header').setAttribute('inert','');
  document.querySelector('main').setAttribute('inert','');
  $('skipIntro').focus({preventScroll:true});
  introTimer=setTimeout(closeIntro,2950);
}
$('skipIntro').onclick=closeIntro;
$('creditsToggle').onclick=()=>{
  const panel=$('creditsPanel');panel.hidden=!panel.hidden;
  $('creditsToggle').setAttribute('aria-expanded',String(!panel.hidden));
};
showIntro();
const titles={movie:'Films du moment',tv:'Séries à découvrir',anime:'Animes de la semaine'};
const visual=row=>row.poster||row.backdrop;
const viewer=player(api,lost);
const explorer=createExplorer(api,lost,(row,button)=>viewer.open(row,button));
let user=null,featured=null,afterLogin=null,lastView=null,register=false,clock,screenCode='',busy=false;
if(location.hash||location.search)history.replaceState(null,'','/');
function say(text){$('status').textContent=text}
function element(tag,cls,text=''){const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
async function api(op,data,params={}){
  const options={cache:'no-store',credentials:'same-origin'};
  if(data){options.method='POST';options.headers={'Content-Type':'application/json'};options.body=JSON.stringify(data)}
  const url='/api/xelbox?'+new URLSearchParams({op,...params});
  const res=await fetch(url,options);
  const result=await res.json();
  if(!res.ok){const err=new Error(result.error);err.status=res.status;throw err}
  return result;
}
function cancel(){
  clearInterval(clock);screenCode='';$('code').textContent='';$('pending').hidden=true;
  $('login').hidden=!!user;$('profile').hidden=!user;
}
function labelsForUser(){
  $('moreInfo').hidden=!!user;$('switch').textContent=user?'Explorer':'Connexion';
}
function mode(screen){
  cancel();say('');$('password').value='';$('tvCode').value='';$('reset').hidden=true;
  if(!$('viewer').hidden)viewer.close();
  explorer.leave();
  for(const id of ['gate','home','library','live'])$(id).hidden=screen!==id;
  $('tools').hidden=screen!=='library';$('jump').hidden=screen!=='home'&&screen!=='live';
  $('switch').hidden=screen!=='home'&&screen!=='live';labelsForUser();window.scrollTo(0,0);
}
function toggle(value){
  register=value;
  $('greeting').textContent=user?user.name:value?'Créer un compte':'Connexion';
  $('password').autocomplete=value?'new-password':'current-password';
  $('submit').textContent=value?'Créer mon compte':'Se connecter';
  $('signup').textContent=value?'J’ai déjà un compte':'Créer un compte';
  $('rules').hidden=!value;$('reset').hidden=true;
}
function gate(msg=''){
  mode('gate');toggle(false);say(msg);
  $('gateBack').textContent=user?'← Retour':'← Catalogue';
  $(user?'tvCode':'name').focus({preventScroll:true});
}
function lost(){
  user=null;afterLogin=null;lastView=null;gate('Session expirée. Connecte-toi à nouveau.');
}
function go(kind='movie',item=null){
  if(!user){afterLogin={kind,item};gate();return}
  lastView={kind,item};mode('library');
  const query=item&&item.kind==='anime'?item.title.replace(/ S[0-9]+( P[0-9]+)?$/,''):'';
  explorer.start(kind,query,item);
}
function home(){afterLogin=null;lastView=null;mode('home')}
function problem(e){
  return ({
    login:'Pseudo ou mot de passe incorrect.',
    storage:'Connexion indisponible. Le stockage privé ne répond pas.',
    devices:'Deux écrans sont déjà connectés. Déconnecte un écran pour continuer.',
    credentials:'Vérifie le pseudo et la longueur du mot de passe.',
    taken:'Ce pseudo est déjà utilisé.',
    slow:'Trop de demandes. Réessaie un peu plus tard.',
    pairing:'Code non validé, expiré ou déjà utilisé. Vérifie le code sur ton téléphone.'
  })[e.message]||'Connexion interrompue. Réessaie.';
}
async function run(op,data,done){
  if(busy)return;
  busy=true;say('Vérification…');
  try{
    const result=await api(op,data);
    say('');done(result);
  }catch(e){
    if(op==='login'&&e.message==='devices')$('reset').hidden=false;
    if(e.status===401&&user)lost();else say(problem(e));
  }finally{busy=false}
}
function welcome(result){
  user=result.user;const target=afterLogin;afterLogin=null;
  go(target&&target.kind||'movie',target&&target.item);
}
$('switch').onclick=()=>go();
$('gateBack').onclick=()=>user&&lastView?go(lastView.kind,lastView.item):home();
$('brand').onclick=home;
$('account').onclick=()=>gate();
$('moreInfo').onclick=()=>go();
$('feature').onclick=()=>go('movie',featured);
$('search').maxLength=96;
$('search').onsearch=()=>{if(!$('search').value)explorer.submit()};
$('signup').onclick=()=>{toggle(!register);say('');$('name').focus()};
function sign(reset){
  run(register?'register':'login',{name:$('name').value.trim(),pass:$('password').value,reset},welcome);
}
$('form').onsubmit=e=>{e.preventDefault();sign(false)};
$('reset').onclick=()=>sign(true);
$('pair').onclick=()=>run('pair',{},result=>{
  screenCode=result.code;$('login').hidden=true;$('pending').hidden=false;
  $('code').textContent=screenCode.slice(0,4)+' '+screenCode.slice(4);
  $('claim').disabled=false;$('claim').focus();
  const start=Date.now();
  function tick(){
    const seconds=Math.max(0,300-Math.floor((Date.now()-start)/1000));
    $('clock').textContent=seconds?'Expire dans '+Math.floor(seconds/60)+' min '+seconds%60+' s':'Ce code a expiré.';
    if(seconds===0){$('claim').disabled=true;clearInterval(clock)}
  }
  clock=setInterval(tick,1000);tick();
});
$('cancel').onclick=()=>{cancel();say('');$('pair').focus()};
$('approval').onsubmit=e=>{
  e.preventDefault();
  run('approve',{code:$('tvCode').value},()=>{$('tvCode').value='';say('Code validé. Termine la connexion sur ta TV.')});
};
$('claim').onclick=()=>run('claim',{code:screenCode},welcome);
function logout(all){run('logout',{all},()=>{user=null;$('name').value='';home()})}
$('exit').onclick=()=>logout(false);
$('exitAll').onclick=()=>logout(true);
const labels={movie:'Film',tv:'Série',anime:'Anime'};
async function shelf(kind,box){
  const title=element('h2','',titles[kind]);
  const head=element('div','heading');
  const all=element('button','quiet','Explorer →');all.onclick=()=>go(kind);
  head.append(title,all);
  const track=element('div','strip');box.textContent='';box.append(head,track);
  track.append(element('p','omegaHelp','Chargement…'));
  try{
    const {items,stored}=await api('trends',null,{kind});
    if(stored)$('notice').textContent='Dernière sélection enregistrée';
    track.textContent='';
    if(kind==='movie'){
      featured=items.find(x=>x.backdrop)||items[0];
      const art=$('artwork');art.onerror=()=>art.hidden=true;
      if(visual(featured))art.src=featured.backdrop||featured.poster;
      $('synopsis').textContent=featured.overview||'Explore les tendances et retrouve les fiches de tes films, séries et animes.';
      $('spotTitle').textContent=featured.title;
      $('spotMeta').textContent=['À la une',featured.year,'Fiche film'].filter(Boolean).join('  ·  ');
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
    retry.onclick=()=>shelf(kind,box);track.textContent='';track.append(retry);
  }
}
for(const b of $('jump').children){
  const kind=b.dataset.k;
  if(kind==='live'){b.onclick=()=>{mode('live');$('liveFilters').querySelector('[aria-pressed=true]').focus({preventScroll:true})};continue;}
  const box=element('section','shelf');$('sections').append(box);
  b.onclick=()=>{if($('home').hidden)home();box.scrollIntoView({block:'start'});const first=box.querySelector('button');if(first)first.focus({preventScroll:true})};
  shelf(kind,box);
}

for (const button of $('liveFilters').children) {
  button.onclick=()=>{
    const filter=button.dataset.filter;
    let count=0;
    for(const card of $('liveItems').children){
      const matches=filter==='all'||card.dataset.region===filter||(filter==='sport'&&card.dataset.sport==='true')||(filter==='canal'&&card.dataset.canal==='true');
      card.hidden=!matches;if(matches)count++;
    }
    for(const candidate of $('liveFilters').children)candidate.setAttribute('aria-pressed',String(candidate===button));
    $('liveCount').textContent=count+' chaîne'+(count!==1?'s':'');
  };
}
async function check(){
  const before=user;
  try{
    const result=await api('session');
    if(before!==user)return;
    if(user&&!result.user)return lost();
    user=result.user;labelsForUser();
    if(user&&!$('gate').hidden&&!$('login').hidden)welcome(result);
  }catch{}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
window.addEventListener('pageshow',check);
document.addEventListener('keydown',e=>{
  if(introActive){if(e.key==='Escape'||e.key==='Enter'||e.keyCode===10009||e.keyCode===461){e.preventDefault();closeIntro()}else if(e.key==='Tab'||/^Arrow/.test(e.key||'')){e.preventDefault();$('skipIntro').focus()}return}
  const modal=!$('viewer').hidden,current=document.activeElement;
  const editing=current.tagName==='INPUT';
  const legacy={13:'Enter',27:'Escape',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'};
  const key=!e.key||e.key==='Unidentified'?legacy[e.keyCode]:e.key;
  if(key==='Escape'||e.keyCode===10009||e.keyCode===461||(key==='Backspace'&&!editing)){
    e.preventDefault();
    if(modal)viewer.close();
    else if(!$('pending').hidden)$('cancel').click();
    else if(!$('gate').hidden)$('gateBack').click();
    else if(!$('library').hidden&&!$('omegaDetail').hidden)explorer.back();
    else home();
    return;
  }
  if(modal&&viewer.handle(e,key)){e.preventDefault();return}
  if(key==='Enter'&&current===$('search')){e.preventDefault();explorer.submit();return}
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(key))return;
  if(key==='Tab'&&!modal)return;
  const horizontal=key==='ArrowLeft'||key==='ArrowRight';
  if(horizontal&&editing)return;
  if(!horizontal&&!modal&&key!=='Tab'){
    const rows=$('omegaEpisodes');
    const row=current.closest('.omegaRow');
    const fromSeason=current.parentNode===$('omegaSeasons');
    const focusLine=line=>{(line.querySelector('button')||line).focus()};
    if(key==='ArrowDown'&&fromSeason&&rows.firstElementChild){
      e.preventDefault();focusLine(rows.firstElementChild);return;
    }
    if(row){
      const nextRow=key==='ArrowDown'?row.nextElementSibling:row.previousElementSibling;
      if(nextRow){e.preventDefault();focusLine(nextRow);return}
      if(key==='ArrowUp'){
        const active=$('omegaSeasons').querySelector('[aria-pressed=true]');
        if(active){e.preventDefault();active.focus();return}
      }
    }
  }
  const buttons=Array.from((modal?$('viewer'):document).querySelectorAll('button:not(:disabled),input,a[href],video[tabindex]')).filter(b=>b.offsetWidth&&b.offsetHeight&&b.getAttribute('tabindex')!=='-1');
  if(!buttons.length)return;
  e.preventDefault();
  if(key==='Tab'){const i=buttons.indexOf(current);buttons[i<0?(e.shiftKey?buttons.length-1:0):(i+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return}
  const dir=['ArrowUp','ArrowLeft'].includes(key)?-1:1;
  const center=b=>{const r=b.getBoundingClientRect();return horizontal?[r.x+r.width/2,r.y+r.height/2]:[r.y+r.height/2,r.x+r.width/2]};
  const [x,y]=center(current);
  let next,score=Infinity;
  for(const b of buttons){
    const [u,v]=center(b),dist=(u-x)*dir,off=Math.abs(v-y);
    if(dist<5)continue;
    const value=dist+off*2.5;
    if(value<score){score=value;next=b}
  }
  if(next)next.focus();else if(!buttons.includes(current))buttons[0].focus();
});
})();
