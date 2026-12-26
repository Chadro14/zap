'use strict';
function createExplorer(api,lost,playLocal){
  const $=id=>document.getElementById(id);
  const active=()=>!$('omegaPane').hidden;
  const kinds={movie:'Films',tv:'Séries',anime:'Animes'};
  const headings={movie:'Films du moment',tv:'Séries du moment',anime:'Animes de la semaine'};
  const press=(el,on)=>el.setAttribute('aria-pressed',String(on));
  const node=(tag,cls,text='')=>{
    const x=document.createElement(tag);x.className=cls;x.textContent=text;return x;
  };
  const get=(op,params)=>api('/omega/'+op+'?'+new URLSearchParams(params));
  const episodeCount=n=>n+' épisode'+(n===1?'':'s');
  let kind='movie',version=0,last=null;
  function state(note='',retry=null){
    $('omegaStatus').textContent=note;
    $('omegaRetry').hidden=!retry;
    $('omegaRetry').onclick=retry;
  }
  function problem(error,again){
    if(error.status===401){lost();return}
    state(error.status===429?'Trop de requêtes. Réessaie dans un instant.':'Omega ne répond pas pour ce titre. Réessaie dans un instant.',again);
  }
  function back(){
    ++version;state();
    $('omegaHome').hidden=false;$('omegaDetail').hidden=true;
    if(last?.isConnected)last.focus();
  }
  function input(){
    last=null;back();
    $('omegaItems').textContent='';$('omegaCount').textContent='';
    $('omegaHeading').textContent=kinds[kind];
    state('Appuie sur Rechercher ou sur Entrée.');
  }
  function image(item){
    if(item.poster){
      const img=node('img','omegaPoster');img.alt='';img.src=item.poster;
      img.loading='lazy';img.referrerPolicy='no-referrer';
      img.onerror=()=>img.replaceWith(node('span','omegaPlaceholder',item.title.slice(0,1)));
      return img;
    }
    return node('span','omegaPlaceholder',item.title.slice(0,1));
  }
  async function listEpisodes(s,b){
    const task=++version;
    for(const btn of $('omegaSeasons').children)press(btn,btn===b);
    $('omegaEpisodes').textContent='';state('Chargement des épisodes…');
    try{
      const {items}=await get('episodes',{id:s.id});
      if(task!==version)return;
      state(items.length?'':'Aucun épisode répertorié.');
      for(const ep of items){
        const row=node('div','omegaRow');
        const caption=node('span','',ep.number+' · '+(ep.title||'Épisode'));
        const meta=[ep.minutes?ep.minutes+' min':'',''].filter(Boolean);
        if(meta.length)caption.append(node('small','',meta.join(' · ')));
        row.append(caption,node('small','',ep.premium?'Accès Premium':'Fiche'));
        $('omegaEpisodes').append(row);
      }
    }catch(e){if(task===version)problem(e,()=>listEpisodes(s,b))}
  }
  async function open(item,trigger){
    const task=++version;
    last=trigger;
    $('omegaDetail').hidden=false;$('omegaHome').hidden=true;
    for(const id of ['omegaInfo','omegaSeasons','omegaEpisodes'])$(id).textContent='';
    $('omegaBack').focus();state('Ouverture de la fiche…');
    try{
      const d=await get('detail',{kind:item.kind,id:item.id});
      if(task!==version)return;
      state();
      const desc=node('div','omegaDescription');
      const meta=[kinds[d.kind],d.year,d.minutes?d.minutes+' min':''].filter(Boolean);
      desc.append(node('p','eyebrow',meta.join(' · ')),node('h2','',d.title));
      const actions=node('div','buttons');
      if(d.localId){
        const play=node('button','main','Lire dans ZAP');
        play.onclick=()=>playLocal({id:d.localId,code:d.localId,title:d.title,credit:'OmegaTech · Internet Archive'},play);
        actions.append(play);
      }
      desc.append(actions);
      if(!d.localId)desc.append(node('p','omegaHelp','Fiche Omega · Lecture directe indisponible pour ce titre.'));
      $('omegaInfo').append(image(d),desc);
      for(const s of d.seasons){
        const text=s.label+(s.count&&!s.label.startsWith('Film · ')?' · '+episodeCount(s.count):'');
        if(d.kind==='anime'){
          const b=node('button','',text);
          b.onclick=()=>listEpisodes(s,b);$('omegaSeasons').append(b);
        }else{
          $('omegaSeasons').append(node('span','quiet',text));
        }
      }
      if(d.kind==='anime'&&d.seasons.length)listEpisodes(d.seasons[0],$('omegaSeasons').firstChild);
    }catch(e){if(task===version)problem(e,()=>open(item,trigger))}
  }
  async function submit(){
    if(!active())return;
    const q=$('search').value.trim();
    last=null;back();
    const task=version;
    const grid=$('omegaItems');
    grid.textContent='';$('omegaCount').textContent='';
    for(const b of $('omegaKinds').children)press(b,b.dataset.type===kind);
    $('omegaHeading').textContent=q?'Résultats · '+kinds[kind]:headings[kind];
    if(q.length===1){state('Saisis au moins deux caractères.');return}
    state('Recherche en cours…');
    try{
      const {items=[],suggestions=[]}=await get('search',{kind,q});
      if(task!==version)return;
      state(items.length||suggestions.length?'':'Aucun résultat. Essaie un autre titre ou un autre format.');
      $('omegaCount').textContent=items.length?items.length+(items.length===1?' fiche':' fiches'):'';
      for(const item of items){
        const b=node('button','omegaCard');
        b.append(image(item),node('span','caption',item.title),node('span','category',item.year?String(item.year):kinds[item.kind]));
        b.onclick=()=>open(item,b);grid.append(b);
      }
      for(const [i,name] of suggestions.entries()){
        const b=node('button','omegaSuggestion');
        b.append(node('strong','',String(i+1).padStart(2,'0')),node('span','',name));
        b.onclick=()=>{$('search').value=name;submit()};grid.append(b);
      }
      if(document.activeElement===$('search')&&grid.firstChild)grid.firstChild.focus();
    }catch(e){if(task===version)problem(e,submit)}
  }
  for(const b of $('omegaKinds').children)b.onclick=()=>{kind=b.dataset.type;submit()};
  function start(type='movie',query='',item=null){
    kind=type;
    $('search').value=query;
    $('omegaPane').hidden=false;
    if(item?.id){
      for(const b of $('omegaKinds').children)press(b,b.dataset.type===kind);
      $('omegaItems').textContent='';$('omegaCount').textContent='';
      last=null;back();open(item,null);
    }else submit();
  }
  function leave(){
    ++version;last=null;state();$('omegaPane').hidden=true;$('search').value='';
    for(const id of ['omegaItems','omegaInfo','omegaSeasons','omegaEpisodes','omegaCount'])$(id).textContent='';
  }
  function results(){
    if(last?.isConnected)back();else submit();
  }
  $('omegaBack').onclick=results;
  $('omegaGo').onclick=submit;
  return {active,start,leave,back:results,input,submit};
}
