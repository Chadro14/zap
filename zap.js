'use strict';
let titres = [], catalogueMode = '', page = 'home', slide = 0, order = '', filter = '', query = '', currentPage = 0;
let paired = false, modalReturn = null, pairingRun = 0, pairingTimer, toastTimer, activeVideo = null;
const labels = { home:'Accueil', films:'Films', series:'Séries', anime:'Animés', saved:'Ma liste', search:'Recherche' };
const kinds = { film:'Film', serie:'Série', anime:'Animé' };
const $ = id => document.getElementById(id);
const PAGE_SIZE = 48;
function read(key, fallback) { try { return JSON.parse(localStorage.getItem('zap.manifest.' + key)) || fallback; } catch (_) { return fallback; } }
function write(key, data) { try { localStorage.setItem('zap.manifest.' + key, JSON.stringify(data)); return true; } catch (_) { return false; } }
const stored = read('list', []);
const saved = new Set(Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : []);
function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null && text !== '') el.textContent = text;
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
function append(el) { for (let i=1;i<arguments.length;i++) if (arguments[i]) el.appendChild(arguments[i]); return el; }
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.setAttribute('class','icon'); svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','#i-' + name); use.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href','#i-' + name);
  svg.appendChild(use); return svg;
}
function button(text, handler, cls, symbol, label) {
  const el = node('button', '', cls); el.type = 'button';
  if (symbol) el.appendChild(icon(symbol)); if (text) el.appendChild(document.createTextNode(text));
  if (label) el.setAttribute('aria-label', label); el.onclick = handler; return el;
}
function focus(el) { if (window.ZapNavigation) ZapNavigation.focus(el); else if (el) el.focus(); }
function normalize(s) {
  const lower = String(s || '').toLowerCase();
  return (lower.normalize ? lower.normalize('NFD') : lower).replace(/[\u0300-\u036f]/g, '').replace(/['’]/g,' ');
}
function status(w) { return w.rightsStatus === 'authorized' ? 'Droits déclarés' : 'Droits à vérifier'; }
function titleNumber(w) { return 'N° ' + w.id; }
function description(w) {
  const minutes=w.durationSeconds ? Math.max(1,Math.round(w.durationSeconds/60))+' min' : '';
  return [kinds[w.kind], w.year, minutes, w.season != null ? 'Saison '+w.season : '', w.episode != null ? 'Épisode '+w.episode : '', w.genre].filter(Boolean).join(' · ');
}
function toast(message) {
  clearTimeout(toastTimer); $('message').textContent = message;
  toastTimer = setTimeout(function () { $('message').textContent = ''; }, 3000);
}
function artwork(w, cls) {
  const art = node('span', '', 'artwork '+(cls || ''));
  const fallback = node('span', '', 'fallback poster-fallback');
  append(fallback, node('strong', titleNumber(w)), node('span', kinds[w.kind]));
  fallback.setAttribute('aria-hidden','true'); art.appendChild(fallback);
  if (typeof w.poster === 'string' && /^\/posters\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(w.poster)) {
    const img = node('img'); img.alt=''; img.loading='lazy'; img.onerror=() => { img.hidden=true; };
    img.onload=() => { fallback.hidden=true; }; img.src=w.poster; art.appendChild(img);
  }
  return art;
}
function bookmark(w) {
  const b = button('', () => {
    saved.has(w.id) ? saved.delete(w.id) : saved.add(w.id);
    write('list', Array.from(saved)); refresh();
    if (page === 'saved' && !isModalOpen()) draw();
    if (!isModalOpen()) toast(saved.has(w.id) ? 'Ajouté à ma liste' : 'Retiré de ma liste');
  }, 'secondary');
  function refresh() {
    const on = saved.has(w.id); clear(b);
    append(b, icon(on?'check':'plus'), document.createTextNode(on?'Dans ma liste':'Ma liste'));
    b.setAttribute('aria-pressed',String(on));
  }
  refresh(); return b;
}
function hero() {
  const root=$('feature'); clear(root);
  const featured = titres.slice(0, 5);
  if (!featured.length) { root.hidden=true; return; }
  slide = ((slide % featured.length)+featured.length)%featured.length;
  const w=featured[slide], body=node('div','','featureText');
  const meta=node('div','','meta'), actions=node('div','','actions');
  append(meta, node('span',titleNumber(w)), node('span',description(w)), node('span',status(w)));
  append(actions, button('Voir la fiche',()=>detail(w),'cta','play'), bookmark(w));
  append(body,node('div','Catalogue SAYURI V4','overline'),node('h1',w.title),meta,node('p',w.description||'Retrouve les mêmes numéros de référence que dans Sayuri.'),actions);
  const controls=node('div','','switch'), dots=node('div','','dots');
  featured.forEach((item,i)=>{
    const dot=button('',()=>{slide=i;hero();focus($('feature').querySelector('.dots button[aria-current="true"]'));},'','','Titre '+item.id);
    dot.setAttribute('aria-current',String(i===slide)); dots.appendChild(dot);
  });
  const prev=button('',()=>{slide--;hero();focus($('feature').querySelector('.dots button[aria-current="true"]'));},'round','left','Titre précédent');
  const next=button('',()=>{slide++;hero();focus($('feature').querySelector('.dots button[aria-current="true"]'));},'round','right','Titre suivant');
  append(controls,dots,prev,next);
  append(root,body,controls); root.hidden=false;
}
function card(w) {
  const b=button('',()=>detail(w),'card');
  const art=artwork(w); art.appendChild(node('span',titleNumber(w),'runtime'));
  if (w.rightsStatus === 'authorized') art.appendChild(node('span','Droits déclarés','corner'));
  b.title=w.title; b.setAttribute('aria-label',titleNumber(w)+' '+w.title+' · '+status(w));
  b.setAttribute('data-media-id',w.id);
  append(b,art,node('b',w.title),node('small',description(w)+' · '+status(w)));
  return b;
}
function scrollRow(row, direction) {
  const max=Math.max(0,row.scrollWidth-row.clientWidth);
  const x=direction>0 && row.scrollLeft>=max-4 ? 0 : direction<0 && row.scrollLeft<=4 ? max : row.scrollLeft+direction*row.clientWidth*.85;
  try { row.scrollTo({left:x}); } catch (_) { row.scrollLeft=x; }
  if (typeof row.scrollTo!=='function') row.scrollLeft=x;
}
function shelf(title, list, target) {
  if (!list.length) return;
  const section=node('section','','shelf'), top=node('div','','caption'), row=node('div','','cards scroll'), controls=node('div','','controls');
  append(controls,button('Tous ('+list.length+')',()=>go(target),'secondary'),
    button('',()=>scrollRow(row,-1),'round','left','Précédents · '+title),button('',()=>scrollRow(row,1),'round','right','Suivants · '+title));
  append(top,node('h2',title),controls);
  list.slice(0,24).forEach(w=>row.appendChild(card(w))); append(section,top,row); $('catalog').appendChild(section);
}
function select(label, options, value, changed) {
  const el=node('select'); el.setAttribute('aria-label',label);
  for (const pair of options) { const option=node('option',pair[1]); option.value=pair[0]; el.appendChild(option); }
  el.value=value; el.onchange=()=>changed(el.value); return el;
}
function filterItems() {
  let result=titres.filter(w=>{
    if (page==='films') return w.kind==='film';
    if (page==='series') return w.kind==='serie';
    if (page==='anime') return w.kind==='anime';
    if (page==='saved') return saved.has(w.id);
    if (page==='search') {
      const q=normalize(query).trim(), hay=normalize(w.id+' '+w.title+' '+description(w)+' '+(w.description||''));
      const number=q.replace(/^n[°ºo]?\s*/,'');
      return hay.indexOf(q)!==-1 || /^\d+$/.test(number) && Number(number)===Number(w.id);
    }
    return true;
  });
  if (filter==='authorized') result=result.filter(w=>w.rightsStatus==='authorized');
  if (filter==='unverified') result=result.filter(w=>w.rightsStatus==='unverified');
  result.sort(order==='az'?(a,b)=>a.title.localeCompare(b.title,'fr'):(a,b)=>Number(a.id)-Number(b.id));
  return result;
}
function draw() {
  const root=$('catalog'); clear(root); $('feature').hidden=page!=='home'; $('searchBar').hidden=page!=='search';
  Array.from(document.querySelectorAll('nav button')).forEach(n=>{
    if (n.dataset.page===page) n.setAttribute('aria-current','page'); else n.removeAttribute('aria-current');
  });
  if (!titres.length) {
    $('feature').hidden=true;
    root.appendChild(node('p','Aucune référence disponible.','empty-message'));
    return;
  }
  if (page==='home') {
    hero();
    root.appendChild(node('p',titres.length+' références synchronisées depuis une liste Sayuri · lecture soumise aux droits et à l’accès.','catalog-count'));
    shelf('Films',titres.filter(w=>w.kind==='film'),'films');
    shelf('Séries',titres.filter(w=>w.kind==='serie'),'series');
    shelf('Animés',titres.filter(w=>w.kind==='anime'),'anime');
    return;
  }
  const list=filterItems(), maxPage=Math.max(0,Math.ceil(list.length/PAGE_SIZE)-1);
  currentPage=Math.max(0,Math.min(currentPage,maxPage));
  const tools=node('div','','tools'), top=node('div','','topline');
  const filters=select('Filtrer',[['','Tous les titres'],['authorized','Droits déclarés'],['unverified','Droits à vérifier']],filter,v=>{filter=v;currentPage=0;draw();focus(document.querySelector('select[aria-label="Filtrer"]'));});
  const sorting=select('Trier',[['','Par numéro'],['az','De A à Z']],order,v=>{order=v;currentPage=0;draw();focus(document.querySelector('select[aria-label="Trier"]'));});
  append(tools,filters,sorting); append(top,node('h2',labels[page]+' · '+list.length),tools); root.appendChild(top);
  if (!list.length) { root.appendChild(node('p',page==='saved'&&!saved.size?'Ajoute des titres depuis leur fiche pour les retrouver ici.':'Aucune référence pour cette sélection.','empty-message')); return; }
  const grid=node('div','','cards');
  list.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE).forEach(w=>grid.appendChild(card(w))); root.appendChild(grid);
  if (maxPage>0) {
    function flip(n) { currentPage=n; draw(); focus(root.querySelector('.card')); }
    const pagination=node('div','','pagination actions');
    const prev=button('Précédent',()=>flip(currentPage-1),'secondary','left'), next=button('Suivant',()=>flip(currentPage+1),'cta','right');
    prev.disabled=currentPage===0; next.disabled=currentPage===maxPage;
    append(pagination,prev,node('span','Page '+(currentPage+1)+' / '+(maxPage+1)),next); root.appendChild(pagination);
  }
}
function go(target) {
  page=target; filter=order=query=''; currentPage=0; $('query').value=''; draw(); window.scrollTo(0,0);
  if (target==='search') focus($('query'));
}
function isModalOpen() { return $('modal').hasAttribute('open'); }
function stopPairing() { pairingRun++; clearTimeout(pairingTimer); }
function stopVideo() { if(activeVideo){const stage=activeVideo.parentNode;try{activeVideo.pause();activeVideo.removeAttribute('src');activeVideo.load();}catch(_){}activeVideo=null;if(stage&&stage.parentNode)stage.parentNode.removeChild(stage);} }
function closed() {
  stopPairing(); stopVideo(); clear($('content')); document.body.classList.remove('modal-open');
  if (modalReturn && document.body.contains(modalReturn)) focus(modalReturn);
  modalReturn=null;
}
function closeModal() {
  const el=$('modal'); if (!isModalOpen()) return;
  if (typeof el.close==='function') el.close(); else { el.removeAttribute('open'); closed(); }
}
function modal(title) {
  const el=$('modal');
  stopPairing(); stopVideo();
  if (!isModalOpen()) {
    modalReturn=document.activeElement;
    if (typeof el.showModal==='function') el.showModal(); else el.setAttribute('open','');
  }
  document.body.classList.add('modal-open'); $('title').textContent=title; clear($('content')); el.scrollTop=0; focus($('close'));
  return $('content');
}
function jsonFetch(path, body) {
  const options={method:body===undefined?'GET':'POST',cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}};
  if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
  let timer=null;
  if(typeof AbortController==='function'){const ctl=new AbortController();options.signal=ctl.signal;timer=setTimeout(()=>ctl.abort(),7000);}
  return Promise.resolve().then(()=>fetch(path,options)).then(async response=>{
    let data={}; try { data=await response.json(); } catch (_) {}
    return {ok:response.ok,status:response.status,data};
  }).finally(()=>clearTimeout(timer));
}
function setPaired(value) {
  paired=Boolean(value); $('access').textContent=paired?'Appareil validé':'Connexion TV / PC';
  $('access').setAttribute('aria-label',paired?'Appareil connecté : gérer l’accès':'Connexion de cet appareil');
}
async function refreshAccess() {
  try { const r=await jsonFetch('/api/access/state'); setPaired(r.ok&&r.data.authenticated===true); } catch (_) { setPaired(false); }
}
function access() {
  const content=modal('Connexion TV / PC');
  if (paired) {
    append(content,node('p','Cet appareil est validé. Tu peux déconnecter cette session.'),button('Déconnecter cet appareil',async ()=>{
      try { const r=await jsonFetch('/api/auth/revoke',{}); if(!r.ok)throw Error(); setPaired(false); closeModal(); toast('Appareil déconnecté'); }
      catch(_){toast('Impossible de déconnecter cet appareil. Réessaie.');}
    },'secondary'));
    return;
  }
  const state=node('p','Connecte au maximum deux appareils avec ton compte WhatsApp.','playState');
  const pairingDetails=node('div');
  const begin=button('Obtenir un code',async ()=>{
    stopPairing(); clear(pairingDetails); const run=pairingRun; begin.disabled=true; state.textContent='Demande de code…';
    try {
      const r=await jsonFetch('/api/auth/request',{});
      if(run!==pairingRun||!isModalOpen())return;
      const d=r.data;
      if(!r.ok||typeof d.challengeId!=='string'||typeof d.code!=='string'||typeof d.token!=='string'){
        state.textContent='Validation WhatsApp indisponible. Aucun accès n’est activé.'; begin.disabled=false; return;
      }
      let expired=false, checking=false;
      const expires=new Date(d.expiresAt).getTime();
      if(!Number.isFinite(expires)){state.textContent='Code invalide. Réessaie.';begin.disabled=false;return;}
      const instruction=node('p','Envoie cette commande dans ta discussion WhatsApp avec toi-même, depuis le numéro jumelé à SAYURI. Ne l’envoie à aucun contact ni groupe :');
      const code=node('p','.zap '+d.code,'pair-code'); code.setAttribute('aria-live','polite');
      state.textContent='Code à usage unique, valable 10 minutes. Ne partage pas ce code.';
      const check=button('J’ai envoyé le code',()=>poll(),'cta');
      append(pairingDetails,instruction,code,check);
      async function poll(){
        if(run!==pairingRun||checking||expired||!isModalOpen())return;
        if(Date.now()>=expires){expired=true;state.textContent='Code expiré. Demande un nouveau code.';check.disabled=true;begin.disabled=false;return;}
        checking=true; clearTimeout(pairingTimer);
        try{
          const statusResponse=await jsonFetch('/api/auth/status',{challengeId:d.challengeId});
          if(run!==pairingRun||!isModalOpen())return;
          if(statusResponse.ok&&statusResponse.data.status==='confirmed'){
            const redeemed=await jsonFetch('/api/auth/redeem',{challengeId:d.challengeId,token:d.token});
            if(run!==pairingRun||!isModalOpen())return;
            if(redeemed.ok){setPaired(true);closeModal();toast('Appareil validé');return;}
            expired=true;state.textContent='Validation refusée, expirée ou deux appareils déjà associés.';check.disabled=true;begin.disabled=false;return;
          }
          if(!statusResponse.ok){expired=true;state.textContent='Validation indisponible ou expirée.';check.disabled=true;begin.disabled=false;return;}
          state.textContent='En attente de confirmation par SAYURI…';
        }catch(_){state.textContent='Connexion instable. Tu peux réessayer.';}
        finally{checking=false;}
        if(run===pairingRun&&!expired&&isModalOpen())pairingTimer=setTimeout(poll,10000);
      }
      pairingTimer=setTimeout(poll,10000);
    }catch(_){if(run===pairingRun){state.textContent='Validation WhatsApp indisponible.';begin.disabled=false;}}
  },'cta');
  append(content,state,begin,pairingDetails);
}
function detail(w) {
  const content=modal(titleNumber(w)+' · '+w.title), line=node('div','','topline');
  append(line,node('span',description(w)),bookmark(w)); content.appendChild(line);
  if (w.description) content.appendChild(node('p',w.description));
  content.appendChild(node('p',status(w),'rights-state'));
  if (w.rightsStatus!=='authorized') {
    content.appendChild(node('p','Lecture indisponible : les droits de diffusion n’ont pas été vérifiés. Cette fiche conserve son numéro Sayuri.'));
    return;
  }
  const state=node('p','Le statut des droits est déclaré ; la disponibilité du lecteur reste à confirmer.','playState');
  const play=button('Vérifier l’accès au lecteur',async()=>{
    play.disabled=true; state.textContent='Vérification de l’accès…';
    try{
      const r=await jsonFetch('/api/titres/'+encodeURIComponent(w.id)+'/playback');
      if(!isModalOpen()||!content.contains(state))return;
      if(r.status===401){state.textContent='Valide cet appareil via WhatsApp avant de voir le lecteur.';append(content,button('Valider cet appareil',access,'secondary'));}
      else if(r.status===403){state.textContent='Diffusion non autorisée.';}
      else if(r.ok&&r.data.media==='/api/titres/'+w.id+'/media'&&['video/mp4','video/webm'].includes(r.data.contentType)){
        stopVideo();const video=node('video');video.controls=true;video.preload='metadata';video.playsInline=true;video.tabIndex=0;video.setAttribute('aria-label','Lecteur vidéo N° '+w.id);video.setAttribute('playsinline','');
        activeVideo=video;const stage=node('div','','stage');stage.appendChild(video);content.appendChild(stage);
        video.addEventListener('loadedmetadata',()=>{state.textContent='Lecteur prêt : appuie sur Lecture.';});
        video.addEventListener('waiting',()=>{state.textContent='Chargement…';});
        video.addEventListener('playing',()=>{state.textContent='Lecture en cours.';});
        video.addEventListener('error',()=>{state.textContent='Lecture indisponible sur cet appareil. Réessaie plus tard.';});
        video.src=r.data.media;state.textContent='Ouverture du lecteur…';focus(video);
      } else {state.textContent='Aucun lecteur autorisé n’est disponible actuellement.';}
    }catch(_){state.textContent='Connexion au lecteur indisponible.';}
    finally{play.disabled=false;}
  },'cta','play');
  append(content,state,play);
}
function about() {
  const content=modal('Catalogue et disponibilité');
  const declared=titres.filter(w=>w.rightsStatus==='authorized').length;
  append(content,node('h3',titres.length+' références Sayuri'),node('p',catalogueMode==='remote'?'Le manifeste provient de la connexion serveur Sayuri.':catalogueMode==='bundle-stale'?'Connexion Sayuri indisponible : copie de métadonnées affichée.':'Copie de métadonnées Sayuri publiée avec cette version.'),
    node('h3',declared+' droits déclarés'),node('p','Une fiche ou un statut déclaré ne garantit pas la lecture. Aucun média non vérifié n’est transmis par ZAP.'),
    node('h3','Télévision'),node('p','Utilise les flèches directionnelles et OK pour naviguer ; Retour ferme une fiche. La compatibilité réelle dépend de la version de ton téléviseur.'));
}
$('brand').onclick=()=>go('home');
$('region').onclick=$('about').onclick=about;
$('access').onclick=access;
$('close').onclick=closeModal;
$('modal').addEventListener('close',closed);
$('modal').addEventListener('cancel',event=>{event.preventDefault();closeModal();});
$('query').oninput=()=>{query=$('query').value;currentPage=0;draw();};
$('clear').onclick=()=>go('home');
$('searchButton').onclick=()=>go('search');
Array.from(document.querySelectorAll('nav button')).forEach(n=>n.onclick=()=>go(n.dataset.page));
if (window.ZapNavigation) ZapNavigation.attach(document,()=>{
  if(isModalOpen()){closeModal();return true;}
  if(page!=='home'){go('home');focus($('brand'));return true;}
  return false;
});
async function init(){
  $('feature').hidden=true; $('catalog').textContent='Chargement du catalogue Sayuri…';
  try{
    const r=await jsonFetch('/api/catalogue');
    if(!r.ok||r.data.version!==1||!Array.isArray(r.data.items))throw Error('Catalogue incomplet');
    titres=r.data.items; catalogueMode=r.data.mode||'';
    $('connection').textContent=catalogueMode==='remote'?'Sayuri connecté':catalogueMode==='bundle-stale'?'Copie Sayuri · synchronisation indisponible':'Copie Sayuri';
    draw();
  }catch(_){
    $('connection').textContent='Catalogue indisponible'; clear($('catalog')); 
    append($('catalog'),node('p','Impossible de charger le catalogue Sayuri. Aucun ancien catalogue n’est utilisé.'),button('Réessayer',()=>location.reload(),'secondary'));
  }
  refreshAccess();
}
init();
