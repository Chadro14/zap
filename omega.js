'use strict';
function createExplorer(api,lost,play){
  const $=id=>document.getElementById(id);
  const label={movie:'Films',tv:'Séries',anime:'Animes'};
  const node=(tag,cls='',text='')=>{
    const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
  };
  const button=(text,action,style='quiet')=>{
    const n=node('button',style,text);n.onclick=action;return n;
  };
  let seq=0,episodeSeq=0,kind='movie',q='',page=1,sourcePage=1,previous=null,retry;
  const status=text=>{$('omegaStatus').textContent=text};
  function ready(){
    $('omegaRetry').hidden=true;status('');
    $('omegaSeasons').textContent='';$('omegaEpisodes').textContent='';
    ++episodeSeq;return ++seq;
  }
  function failure(e,id,action){
    if(id!==seq)return;
    if(e.status===401)return lost();
    status(e.status===429?'Trop de demandes. Réessaie dans quelques instants.':'Service indisponible pour le moment. Réessaie dans quelques instants.');
    retry=action;$('omegaRetry').hidden=false;
  }
  function poster(item){
    const fallback=node('span','omegaPlaceholder',item.title[0]);
    if(!item.poster)return fallback;
    const img=node('img','omegaPoster');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.onerror=()=>img.replaceWith(fallback);img.src=item.poster;return img;
  }
  function card(row){
    const b=button('',()=>{
      if(!row.id){
        $('search').value=row.title.replace(/ S[0-9]+( P[0-9]+)?$/,'');
        submit();
      }else info(row,b);
    },'omegaCard');
    const meta=[row.year,row.episodeCount?row.episodeCount+' ép.':'',row.id?'Fiche':'Rechercher'].filter(Boolean);
    b.append(poster(row),node('span','caption',row.title),node('span','category',meta.join(' · ')));
    return b;
  }
  function list(){
    $('omegaHome').hidden=false;$('omegaDetail').hidden=true;
    $('pages').hidden=true;$('omegaCount').textContent='';$('omegaItems').textContent='';
    for(const b of $('omegaKinds').children)b.setAttribute('aria-pressed',String(b.dataset.type===kind));
  }
  async function results(n=1,focus=false){
    const id=ready();list();
    page=n;
    $('omegaHeading').textContent=q?label[kind]+' · « '+q+' »':'Tendances · '+label[kind];
    status('Recherche en cours…');
    try{
      const data=await api(q?'search':'trends',null,q?{kind,q,page:kind==='anime'?1:n}:{kind});
      if(id!==seq)return;
      const local=!q||kind==='anime';
      const items=local?data.items.slice((n-1)*12,n*12):data.items;
      $('omegaCount').textContent=items.length+' fiche'+(items.length===1?'':'s');
      for(const item of items)$('omegaItems').append(card(item));
      const more=local?data.items.length>n*12:data.more;
      $('prev').disabled=n===1;$('next').disabled=!more;$('pages').hidden=!more&&n===1;
      $('page').textContent='Page '+n;
      status(!items.length?(more?'Aucun résultat de cette catégorie sur cette page. Essaie la suivante.':'Aucune autre fiche. Essaie un autre titre ou une autre catégorie.'):
        data.partial?'Une source d’animes est indisponible. Résultats partiels.':data.stored?'Dernière sélection enregistrée.':'');
      if(focus)($('omegaItems').firstElementChild||$('pages').querySelector('button:not(:disabled)')||$('search')).focus();
    }catch(e){failure(e,id,()=>results(n,focus))}
  }
  async function episodes(season,title,selected){
    const id=seq,stamp=++episodeSeq;
    for(const b of $('omegaSeasons').children)b.setAttribute('aria-pressed',String(b===selected));
    const box=$('omegaEpisodes');box.textContent='Chargement des épisodes…';
    try{
      const rows=(await api('episodes',null,{id:season.id})).items;
      if(id!==seq||stamp!==episodeSeq)return;
      box.textContent=rows.length?'':'Aucun épisode référencé.';
      for(const row of rows){
        const line=node('div','omegaRow');
        const name=node('span','',row.number+' · '+row.title);
        name.append(node('small','',[row.minutes?row.minutes+' min':'',row.premium?'Premium sur Crunchyroll':'',row.version?'':'Fiche uniquement'].filter(Boolean).join(' · ')));
        line.append(name);
        if(row.version)line.append(button('Lire · '+row.version,e=>play({...row,kind:'episode',title:title+' · '+row.title},e.currentTarget),'main'));
        else line.tabIndex=-1;
        box.append(line);
      }
    }catch(e){
      if(stamp!==episodeSeq)return;
      box.textContent='';failure(e,id,()=>episodes(season,title,selected));
    }
  }
  async function info(row,origin){
    const id=ready();previous=origin;
    $('omegaHome').hidden=true;$('omegaDetail').hidden=false;$('omegaInfo').textContent='';
    $('omegaBack').focus();status('Ouverture de la fiche…');
    const mal=row.id.startsWith('mal-');
    let item=row;
    try{
      if(!mal)item={...row,...await api('detail',null,{kind,id:row.id})};
      if(id!==seq)return;
      status('');
    }catch(e){
      if(id!==seq)return;
      if(e.status===401)return lost();
      failure(e,id,()=>info(row,origin));
    }
    const desc=node('div'),meta=[label[kind],item.year,item.minutes?item.minutes+' min':'',
      ...(item.genres||[]),mal?'MyAnimeList':kind==='anime'?'Crunchyroll':'TMDB'].filter(Boolean);
    desc.append(node('p','eyebrow',meta.join(' · ')),node('h2','',item.title),
      node('p','summary',item.overview||'Aucun résumé fourni pour ce titre.'));
    if(item.version)desc.append(button('Lire · '+item.version,e=>play(item,e.currentTarget),'main'));
    else desc.append(node('p','availability','Fiche uniquement · Lecture non confirmée en RDC'));
    $('omegaInfo').append(poster(item),desc);
    for(const season of item.seasons||[]){
      const text=season.label+(season.count?' · '+season.count+' ép.':'');
      if(season.id)$('omegaSeasons').append(button(text,e=>episodes(season,item.title,e.currentTarget)));
      else $('omegaSeasons').append(node('span','season',text));
    }
  }
  function submit(){
    q=$('search').value.trim();
    if(q.length===1){ready();list();$('omegaHeading').textContent=label[kind];status('Saisis au moins deux caractères.');return}
    results(1,true);
  }
  function back(){
    ready();$('omegaHome').hidden=false;$('omegaDetail').hidden=true;
    if(previous&&previous.isConnected)previous.focus();else results(sourcePage,true);
  }
  $('omegaBack').onclick=back;
  $('prev').onclick=()=>results(page-1,true);
  $('next').onclick=()=>results(page+1,true);
  $('omegaGo').onclick=submit;
  $('omegaRetry').onclick=()=>{$('omegaRetry').hidden=true;retry()};
  for(const b of $('omegaKinds').children)b.onclick=()=>{kind=b.dataset.type;submit()};
  return {submit,back,leave:ready,start(type,query,row){
    kind=type;q=query;sourcePage=1;page=1;
    $('omegaPane').hidden=false;$('search').value=q;
    if(row&&row.id){list();info(row,null)}else{results();$('search').focus()}
    $('verified').textContent='';
    api('availability').then(data=>{
      const n=data.items.length;
      $('verified').textContent=n?n+' lecture'+(n>1?'s':'')+' vérifiée'+(n>1?'s':'')+' en RDC':'Aucune lecture vérifiée en RDC pour le moment.';
    }).catch(()=>{$('verified').textContent='Vérification de la disponibilité en attente.'});
  }};
}
