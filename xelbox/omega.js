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
  const normalHelp=$('help').textContent;
  let enabled=false,feed=false,sessionSeq=0,detail=null,animeFormat='tv',versionSeq=0;
  const languages=entry=>entry.languages.join(' · ')||'Langue à vérifier';
  function sources(){
    const supported=enabled;
    $('animeFormats').hidden=!(feed&&kind==='anime'&&!detail);
    for(const b of $('animeFormats').children)b.setAttribute('aria-pressed',String(b.dataset.format===animeFormat));
    $('catalogSource').hidden=!supported;
    $('verified').hidden=feed;
    $('help').hidden=!!detail&&supported;
    $('omegaPane').classList.toggle('frembedFeed',feed);
    $('omegaItems').classList.toggle('episodeGrid',feed&&!q&&(kind==='tv'||kind==='anime'&&animeFormat==='tv'));
    $('standardCatalog').setAttribute('aria-pressed',String(!feed));
    $('frembedCatalog').setAttribute('aria-pressed',String(feed));
    $('languagePanel').hidden=!supported||!detail;
    $('help').textContent=feed?(q?'Résultats xelbox. Ouvre la fiche pour vérifier les versions sur Frembed.':
      'Les langues sont indiquées par film ou par épisode. Seuls les titres avec un bouton Ouvrir sont lisibles ici.'):
      supported?'Recherche un film, une série ou un anime et ouvre sa fiche pour consulter les versions Frembed.':normalHelp;
  }
  function chooseSource(useFeed){
    feed=useFeed&&enabled;
    q='';$('search').value='';
    results();
  }
  $('standardCatalog').onclick=()=>chooseSource(false);
  $('frembedCatalog').onclick=()=>chooseSource(true);
  for(const b of $('animeFormats').children)b.onclick=()=>{
    animeFormat=b.dataset.format;
    results();
  };
  function showVersions(entry,matching=false){
    const box=$('languageResults');
    box.textContent='';
    const title=entry.title;
    const launch=(e,episode,version)=>{
      const data=kind==='anime'?{kind,format:entry.kind,id:entry.id}:{kind:entry.kind,id:entry.id};
      if(episode){data.season=episode.season;data.episode=episode.episode}
      if(version)data.version=version;
      const caption=title+(episode?' · S'+episode.season+' E'+episode.episode:'')+(version?' · '+version+' souhaitée':'');
      play({external:data,title:caption},e.currentTarget);
    };
    function actions(line,episode){
      const target=episode||entry;
      if(!target.hasPlayer){line.append(node('span','','Fiche uniquement'));return}
      const controls=node('div','editionActions');
      const available=['VF','VOSTFR'].filter(v=>target.languages.includes(v));
      // No language metadata means a manual check, never guess VF from the title.
      if(!available.length)available.push(null);
      for(const version of available){
        const label=version?'Ouvrir · '+version:'Vérifier dans le lecteur';
        const action=button(label,e=>launch(e,episode,version),episode||!version?'quiet':'main');
        action.setAttribute('aria-label',label+' · '+title+(episode?' · Saison '+episode.season+' épisode '+episode.episode:''));
        controls.append(action);
      }
      line.append(controls);
    }
    const playable=entry.hasPlayer||entry.episodes.some(ep=>ep.hasPlayer);
    $('languageStatus').textContent=playable?
      'Versions annoncées par le catalogue. Confirme la langue dans Serveurs et choisis Uqload si disponible. Publicités possibles.':
      'Frembed indique les langues de ce titre. La lecture est indisponible sur Xelbox pour le moment.';
    if(matching){
      box.append(node('strong','matchTitle',title+' · '+(entry.kind==='tv'?'Série':'Film')+(entry.year?' · '+entry.year:'')),
        button('Autres résultats',()=>versions(),'quiet'));
    }
    if(entry.kind==='movie'){
      const line=node('div','editionLine');
      line.append(node('strong','',languages(entry)));actions(line,null);
      box.append(line);return;
    }
    const seasons=new Map();
    for(const item of entry.episodes){
      if(!seasons.has(item.season))seasons.set(item.season,[]);
      seasons.get(item.season).push(item);
    }
    const tabs=node('nav'),episodes=node('div');
    tabs.setAttribute('aria-label','Saisons sur Frembed');
    box.append(tabs,episodes);
    function select(season,tab){
      for(const t of tabs.children)t.setAttribute('aria-pressed',String(t===tab));
      episodes.textContent='';
      for(const episode of seasons.get(season)){
        const line=node('div','editionLine');
        const name=node('span','','Épisode '+episode.episode);
        name.append(node('small','',languages(episode)));line.append(name);
        actions(line,episode);
        episodes.append(line);
      }
    }
    for(const season of seasons.keys()){
      const tab=button(season===0?'Hors-série':'Saison '+season,()=>select(season,tab),'');
      tabs.append(tab);
    }
    const first=detail.episodes?.[0]?.season;
    const keys=Array.from(seasons.keys());
    const active=seasons.has(first)?first:keys[keys.length-1];
    select(active,tabs.children[keys.indexOf(active)]);
  }
  async function animeCandidates(row,active){
    // Do not treat a MAL or Crunchyroll ID as a TMDB ID. The viewer confirms the match.
    const title=row.title.trim().slice(0,96);
    const values=await Promise.allSettled(['tv','movie'].map(type=>api('search',null,{kind:type,q:title,page:1})));
    if(!active())return;
    if(values.some(v=>v.reason?.status===401))return lost();
    const candidates=values.flatMap(v=>(v.value?.items||[]).slice(0,6));
    if(!candidates.length&&values.some(v=>v.reason))throw values.find(v=>v.reason).reason;
    $('languageStatus').textContent=candidates.length?'Confirme le titre, le format et l’année. Les saisons suivent la numérotation de Frembed.':
      'Aucune correspondance. Essaie le titre original dans les ajouts Frembed.';
    for(const row of candidates){
      const name=[row.title,row.kind==='tv'?'Série':'Film',row.year].filter(Boolean).join(' · ');
      $('languageResults').append(button(name,()=>versions(row),'quiet candidate'));
    }
  }
  async function versions(match=null){
    if(!enabled||!detail)return;
    const stamp=seq,rev=++versionSeq;
    const active=()=>stamp===seq&&rev===versionSeq;
    const btn=$('checkLanguages'),box=$('languageResults');
    const moving=document.activeElement===btn||box.contains(document.activeElement);
    if(moving)$('omegaBack').focus();
    box.textContent='';btn.hidden=true;
    $('languageStatus').textContent='Consultation de Frembed…';
    try{
      if(kind==='anime'&&!feed&&!match){
        await animeCandidates(detail,active);
      }else{
        const selected=match||detail;
        const params={kind,id:selected.id};
        if(kind==='anime')params.format=selected.kind;
        const {items}=await api('frembed',null,params);
        if(!active())return;
        if(items.length)showVersions(items[0],!!match);
        else{
          $('languageStatus').textContent='Aucune version référencée sur Frembed pour ce titre.';
          if(match)box.append(button('Autres résultats',()=>versions(),'quiet'));
        }
      }
      if(active()&&moving&&document.activeElement===$('omegaBack'))box.querySelector('button')?.focus();
    }catch(e){
      if(!active())return;
      if(e.status===401)return lost();
      $('languageStatus').textContent=e.status===429?'Trop de demandes. Réessaie un peu plus tard.':'Recherche indisponible pour le moment.';
      btn.hidden=false;btn.textContent='Réessayer Frembed';
    }
  }
  $('checkLanguages').onclick=()=>versions();
  function ready(){
    detail=null;$('languagePanel').hidden=true;$('languageResults').textContent='';
    $('languageStatus').textContent='';$('checkLanguages').hidden=false;
    $('checkLanguages').textContent='Voir les versions Frembed';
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
    if(row.languages){
      b.classList.add('feedCard');
      // A card can summarize several episodes with different versions.
      const tag=row.kind==='movie'?languages(row):
        row.episodes.length===1?languages(row.episodes[0]):'Langues par épisode';
      b.append(node('span','languageTag',tag));
      if(kind==='anime'&&row.kind==='tv'){
        b.firstElementChild.remove();
        b.prepend(node('span','episodeLabel','Série animée'));
        b.querySelector('.category').textContent=[row.year,'Saisons et épisodes'].filter(Boolean).join(' · ');
      }else if(row.episodes.length){
        const last=row.episodes[row.episodes.length-1];
        b.firstElementChild.remove();
        const marker=node('span','episodeLabel','S'+last.season+'  ·  E'+last.episode);
        b.prepend(marker);
        b.querySelector('.category').textContent=(row.year?row.year+' · ':'')+
          row.episodes.length+' épisode'+(row.episodes.length>1?'s':'')+' sur cette page';
      }
    }
    return b;
  }
  function list(){
    sources();
    $('omegaHome').hidden=false;$('omegaDetail').hidden=true;
    $('pages').hidden=true;$('omegaCount').textContent='';$('omegaItems').textContent='';
    for(const b of $('omegaKinds').children)b.setAttribute('aria-pressed',String(b.dataset.type===kind));
  }
  async function results(n=1,focus=false){
    const id=ready();list();
    page=n;
    $('omegaHeading').textContent=feed&&!q?'Ajouts Frembed · '+label[kind]:q?label[kind]+' · « '+q+' »':'Tendances · '+label[kind];
    status('Recherche en cours…');
    try{
      const lookup=feed&&kind==='anime'?animeFormat:kind;
      const feedParams=kind==='anime'?{kind,format:animeFormat,page:n}:{kind,page:n};
      const data=feed&&!q?await api('frembed',null,feedParams):
        await api(q?'search':'trends',null,q?{kind:lookup,q,page:lookup==='anime'?1:n}:{kind});
      if(id!==seq)return;
      const local=!feed&&(!q||kind==='anime');
      const items=local?data.items.slice((n-1)*12,n*12):data.items;
      $('omegaCount').textContent=items.length+' fiche'+(items.length===1?'':'s');
      for(const item of items)$('omegaItems').append(card(item));
      const more=local?data.items.length>n*12:data.more;
      $('prev').disabled=n===1;$('next').disabled=!more;$('pages').hidden=!more&&n===1;
      $('page').textContent='Page '+n;
      status(!items.length?(more?'Aucun résultat de cette catégorie sur cette page. Essaie la suivante.':'Aucune autre fiche. Essaie un autre titre ou une autre catégorie.'):
        data.partial?'Une source d’animes est indisponible. Résultats partiels.':data.stored?'Dernière sélection enregistrée.':'');
      if(focus)($('omegaItems').firstElementChild||$('pages').querySelector('button:not(:disabled)')||$('search')).focus();
    }catch(e){
      failure(e,id,()=>results(n,focus));
      if(id===seq&&feed&&e.status!==401&&e.status!==429)
        status('Frembed est indisponible. Réessaie ou choisis « Catalogue xelbox ».');
    }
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
        name.append(node('small','',[row.minutes?row.minutes+' min':'',row.premium?'Accès premium chez le fournisseur':'',row.version?'':'Fiche uniquement'].filter(Boolean).join(' · ')));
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
    if(feed)$('omegaInfo').append(node('h2','',row.title));
    detail=row;sources();
    if(feed)versions();
    let item=row;
    try{
      if(!mal)item={...row,...await api('detail',null,{kind:feed?row.kind:kind,id:row.id})};
      if(id!==seq)return;
      status('');
    }catch(e){
      if(id!==seq)return;
      if(e.status===401)return lost();
      if(feed)status('Résumé xelbox indisponible. Les informations de Frembed restent accessibles.');
      else failure(e,id,()=>info(row,origin));
    }
    const desc=node('div'),meta=[label[kind],item.year,item.minutes?item.minutes+' min':'',
      ...(item.genres||[])].filter(Boolean);
    desc.append(node('p','eyebrow',meta.join(' · ')),node('h2','',feed?row.title:item.title));
    const summary=node('p','summary',item.overview||'Aucun résumé fourni pour ce titre.');
    if(feed){
      if(item.overview){
        summary.hidden=true;
        const expand=button('Voir le résumé',()=>{
          summary.hidden=!summary.hidden;
          expand.textContent=summary.hidden?'Voir le résumé':'Masquer le résumé';
          expand.setAttribute('aria-expanded',String(!summary.hidden));
        });
        expand.setAttribute('aria-expanded','false');
        desc.append(expand,summary);
      }
    }else desc.append(summary);
    if(item.version)desc.append(button('Lire · '+item.version,e=>play(item,e.currentTarget),'main'));
    else if(!feed)desc.append(node('p','availability','Aucune édition MP4 vérifiée en RDC'));
    $('omegaInfo').textContent='';
    if(feed&&!item.poster)desc.classList.add('noCover');
    else $('omegaInfo').append(poster(item));
    $('omegaInfo').append(desc);
    for(const season of feed?[]:item.seasons||[]){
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
    ready();sources();$('omegaHome').hidden=false;$('omegaDetail').hidden=true;
    if(previous&&previous.isConnected)previous.focus();else results(sourcePage,true);
  }
  $('omegaBack').onclick=back;
  $('prev').onclick=()=>results(page-1,true);
  $('next').onclick=()=>results(page+1,true);
  $('omegaGo').onclick=submit;
  $('omegaRetry').onclick=()=>{$('omegaRetry').hidden=true;retry()};
  for(const b of $('omegaKinds').children)b.onclick=()=>{
    kind=b.dataset.type;
    if(feed&&!$('search').value.trim())chooseSource(true);
    else submit();
  };
  return {submit,back,leave(){++sessionSeq;ready()},start(type,query,row){
    const stamp=++sessionSeq;
    enabled=false;feed=false;animeFormat='tv';
    kind=type;q=query;sourcePage=1;page=1;
    $('omegaPane').hidden=false;$('search').value=q;
    if(row&&row.id){list();info(row,null)}else{results();$('search').focus()}
    $('verified').textContent='';
    api('availability').then(data=>{
      if(stamp!==sessionSeq)return;
      enabled=data.frembed===true;sources();
      const n=data.items.length;
      $('verified').textContent=n?n+' lecture'+(n>1?'s':'')+' vérifiée'+(n>1?'s':'')+' en RDC':'Aucune lecture vérifiée en RDC pour le moment.';
    }).catch(()=>{if(stamp===sessionSeq)$('verified').textContent='Vérification de la disponibilité en attente.'});
  }};
}
