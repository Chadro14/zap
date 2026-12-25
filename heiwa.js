'use strict';
function createPartnerView(api,lost){
  const $=id=>document.getElementById(id);
  const button=(cls,text)=>{
    const b=document.createElement('button');b.className=cls;b.textContent=text;return b;
  };
  const span=(cls,text)=>{
    const s=document.createElement('span');s.className=cls;s.textContent=text;return s;
  };
  const pressed=(b,value)=>b.setAttribute('aria-pressed',String(value));
  const active=()=>!$('heiwaPane').hidden;
  const isOpen=()=>!$('heiwaCinema').hidden;
  const get=(path,params)=>api('/heiwa/'+path+'?'+new URLSearchParams(params));
  let generation=0,screen=0,request=0,timer,previous,page=1,type='',lang='',savedSearch='';
  function resetFrame(){
    ++request;
    $('heiwaFrame').querySelector('iframe')?.remove();
    $('heiwaNote').hidden=false;
    $('heiwaAgain').hidden=true;
    $('heiwaAgain').onclick=null;
  }
  function close(){
    if(!isOpen())return;
    ++screen;
    resetFrame();
    $('heiwaCinema').hidden=true;
    $('heiwaEdits').textContent='';$('heiwaSeasons').textContent='';
    $('heiwaTitle').textContent='';$('heiwaInfo').textContent='';
    document.body.classList.remove('watching');
    if(previous?.isConnected)previous.focus({preventScroll:true});
    previous=null;
  }
  function local(){
    ++generation;clearTimeout(timer);close();
    if(active())$('search').value=savedSearch;
    $('search').placeholder='Titre, numéro, auteur…';
    $('localPane').hidden=false;$('heiwaPane').hidden=true;
    pressed($('localSource'),true);pressed($('heiwaSource'),false);
    $('heiwaGrid').textContent='';
    type=lang=savedSearch='';
  }
  function configure(enabled){
    local();$('sources').hidden=!enabled;
  }
  function message(e){
    if(e.status===429)return 'Trop de demandes. Réessaie dans un instant.';
    if(e.status===404)return 'Cette version est indisponible. Essaie une autre langue ou un autre épisode.';
    return 'HeiwaStream ne répond pas. Ta collection Sayuri reste disponible.';
  }
  function retry(e,fn){
    if(e.status===401){lost();return}
    $('heiwaNote').textContent=message(e);
    $('heiwaAgain').hidden=false;$('heiwaAgain').onclick=fn;
  }
  async function play(item,edition,language,b){
    resetFrame();
    const id=request;
    const params={id:item.id,type:item.type,lang:language};
    let label=language;
    if(edition.episode){
      params.season=edition.season;params.episode=edition.episode;
      label='S'+edition.season+' · Épisode '+edition.episode+' · '+language;
    }
    for(const btn of $('heiwaEdits').querySelectorAll('button'))pressed(btn,b===btn);
    $('heiwaInfo').textContent=label;$('heiwaNote').textContent='Ouverture du lecteur…';
    $('heiwaCinema').scrollTop=0;
    try{
      const result=await get('player',params);
      if(id!==request)return;
      const frame=document.createElement('iframe');
      frame.title=item.title+' · '+label+' · HeiwaStream';
      frame.referrerPolicy='strict-origin-when-cross-origin';
      frame.allow='fullscreen; encrypted-media; picture-in-picture';
      frame.allowFullscreen=true;
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
      frame.src=result.url;
      $('heiwaNote').hidden=true;$('heiwaFrame').append(frame);
    }catch(e){if(id===request)retry(e,()=>play(item,edition,language,b))}
  }
  function showEditions(item,editions){
    $('heiwaSeasons').textContent='';$('heiwaEdits').textContent='';
    const seasons=Array.from(new Set(editions.map(v=>v.season)));
    function choose(season){
      resetFrame();
      $('heiwaNote').textContent=item.type==='film'?'Choisis une langue.':'Choisis un épisode et une langue.';
      $('heiwaInfo').textContent=item.type==='film'?'Film':'Anime';
      $('heiwaEdits').textContent='';
      for(const b of $('heiwaSeasons').children)pressed(b,Number(b.dataset.season)===season);
      for(const edition of editions.filter(v=>v.season===season)){
        const line=document.createElement('div');line.className='episode';
        if(edition.episode)line.append(span('','Ép. '+edition.episode));
        for(const language of edition.languages){
          const b=button('quiet',language);
          if(edition.episode)b.setAttribute('aria-label','Épisode '+edition.episode+' en '+language);
          b.onclick=()=>play(item,edition,language,b);line.append(b);
        }
        $('heiwaEdits').append(line);
      }
    }
    for(const season of seasons){
      if(season==null)continue;
      const b=button('quiet',season?'Saison '+season:'Hors-série');
      b.dataset.season=season;b.onclick=()=>choose(season);$('heiwaSeasons').append(b);
    }
    if(!editions.length){$('heiwaNote').textContent='Aucun épisode VF ou VOSTFR disponible.';return}
    choose(editions.find(v=>!lang||v.languages.includes(lang))?.season??seasons[0]);
  }
  async function open(item,trigger){
    const id=++screen;
    resetFrame();previous=trigger;
    $('heiwaTitle').textContent=item.title;$('heiwaInfo').textContent=item.type==='film'?'Film':'Anime';
    $('heiwaNote').textContent='Recherche des épisodes…';
    $('heiwaCinema').hidden=false;document.body.classList.add('watching');
    $('heiwaCinema').scrollTop=0;$('heiwaBack').focus({preventScroll:true});
    if(item.type==='film'){showEditions(item,[item]);return}
    try{
      const result=await get('episodes',{id:item.id});
      if(id===screen)showEditions(item,result.items);
    }catch(e){if(id===screen)retry(e,()=>open(item,trigger))}
  }
  function card(item){
    const b=button('card',''),art=span('cover','');
    if(item.poster){
      const img=document.createElement('img');
      img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
      img.onerror=()=>img.remove();img.src=item.poster;art.append(img);
    }
    const tag=item.type==='film'?'Film':'Anime';
    art.append(span('badge',item.languages.join(' · ')));
    b.append(art,span('caption',item.title),span('category',[tag,item.year].filter(Boolean).join(' · ')));
    b.onclick=()=>open(item,b);
    return b;
  }
  function focus(){$('heiwaGrid').querySelector('button')?.focus()}
  async function browse(target=1,move=false){
    if(!active())return;
    clearTimeout(timer);
    const id=++generation,q=$('search').value.trim().slice(0,100);
    page=target;
    $('heiwaRetry').hidden=$('heiwaNext').hidden=$('heiwaPrev').hidden=true;
    $('heiwaGrid').textContent='';$('heiwaPage').textContent='';
    $('heiwaStatus').textContent='Chargement du catalogue…';
    $('heiwaHeading').textContent=q?'Résultats':type==='anime'?'Animes':type==='film'?'Films':'Films et animes';
    for(const b of $('heiwaTypes').children)pressed(b,b.dataset.value===type);
    for(const b of $('heiwaLang').children)pressed(b,b.dataset.value===lang);
    try{
      const result=await get('catalogue',{q,page:target,type,lang});
      if(id!==generation)return;
      for(const item of result.items)$('heiwaGrid').append(card(item));
      $('heiwaPage').textContent='Page '+target;
      $('heiwaStatus').textContent=result.items.length?'':result.more?'Aucun titre sur cette page avec ces filtres.':'Aucun titre disponible avec ces filtres.';
      $('heiwaPrev').hidden=target===1;$('heiwaNext').hidden=!result.more;
      if(move){
        window.scrollTo(0,0);
        if(result.items.length)focus();else $('search').focus();
      }
    }catch(e){
      if(id!==generation)return;
      if(e.status===401){lost();return}
      $('heiwaStatus').textContent=message(e);$('heiwaRetry').hidden=false;
      $('heiwaPrev').hidden=target===1;
    }
  }
  function search(){
    clearTimeout(timer);++generation;
    $('heiwaGrid').textContent='';
    $('heiwaNext').hidden=$('heiwaPrev').hidden=$('heiwaRetry').hidden=true;
    $('heiwaStatus').textContent='Recherche…';
    timer=setTimeout(()=>browse(),450);
  }
  $('heiwaSource').onclick=()=>{
    if(active()||$('sources').hidden)return;
    savedSearch=$('search').value;$('search').value='';
    $('search').placeholder='Film ou anime…';
    $('localPane').hidden=true;$('heiwaPane').hidden=false;
    pressed($('localSource'),false);pressed($('heiwaSource'),true);
    browse();
  };
  $('localSource').onclick=local;
  $('heiwaBack').onclick=close;
  $('heiwaNext').onclick=()=>browse(page+1,true);
  $('heiwaPrev').onclick=()=>browse(page-1,true);
  $('heiwaRetry').onclick=()=>browse(page,true);
  for(const b of $('heiwaTypes').children)b.onclick=()=>{type=b.dataset.value;browse()};
  for(const b of $('heiwaLang').children)b.onclick=()=>{lang=lang===b.dataset.value?'':b.dataset.value;browse()};
  return {active,configure,local,isOpen,close,search,focus};
}
