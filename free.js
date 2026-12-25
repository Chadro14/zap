'use strict';
function createDiscovery(){
  const $=id=>document.getElementById(id);
  const node=(tag,cls,text)=>{
    const n=document.createElement(tag);
    n.className=cls;
    if(text)n.textContent=text;
    return n;
  };
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
  const label=v=>v.languages.join(' / ');
  const epKey=v=>v.season+'-'+v.ep;
  const press=(b,on)=>b.setAttribute('aria-pressed',String(on));
  const params=()=>new URLSearchParams(location.search);
  const isOpen=()=>!$('cinema').hidden;
  const visible=()=>!$('discover').hidden;
  let list,loading,kind='tout',lang='',previous,selected,generation=0;
  function artwork(img,v,large=false){
    const root='https://i.ytimg.com/vi/'+v.id+'/';
    img.alt='';img.referrerPolicy='no-referrer';
    img.onerror=()=>{
      if(img.src.endsWith('maxresdefault.jpg'))img.src=root+'hqdefault.jpg';
      else img.hidden=true;
    };
    img.src=root+(large?'maxresdefault':'hqdefault')+'.jpg';
  }
  function card(item){
    const b=node('button','card'),art=node('span','cover'),img=node('img','');
    const versions=item.videos.filter(v=>!lang||v.languages.includes(lang));
    const languages=Array.from(new Set(versions.flatMap(v=>v.languages)));
    img.loading='lazy';img.decoding='async';artwork(img,versions[0]);
    const episodes=new Set(versions.map(epKey)).size;
    art.append(img,node('em','',languages.join(' · ')));
    const detail=item.type==='anime'?item.year+' · '+episodes+' ép.':item.genre;
    b.append(art,node('span','caption',item.title),node('span','category',detail+' · YouTube'));
    b.title=item.title;
    b.onclick=()=>launch(item,versions[0],b);
    return b;
  }
  function shelf(title,items){
    if(!items.length)return;
    const part=node('section','shelf'),head=node('div','heading'),grid=node('div','tiles');
    head.append(node('h2','',title),node('span','amount',items.length+(items.length>1?' titres':' titre')));
    part.append(head,grid);$('shelves').append(part);
    items.forEach(x=>grid.append(card(x)));
  }
  function render(){
    const term=norm($('find').value);
    $('spot').hidden=!!(term||lang||kind!=='tout');
    for(const b of $('kinds').children)press(b,b.dataset.tab===kind);
    for(const b of $('languages').children)press(b,b.dataset.lang===lang);
    $('languages').lastElementChild.hidden=kind==='films';
    if(!list)return;
    const matches=list.filter(item=>(!lang||item.videos.some(v=>v.languages.includes(lang)))&&item.match.includes(term));
    const anime=kind==='films'?[]:matches.filter(x=>x.type==='anime');
    const films=kind==='anime'?[]:matches.filter(x=>x.type==='film');
    $('shelves').textContent='';
    if(kind==='tout'&&!term&&!lang){
      const top=anime.filter(item=>item.key!=='blue-lock').slice(0,4);
      shelf('Les animes du moment',top);
      shelf('Films à découvrir',films.slice(0,4));
      shelf('Animes de 2024 à 2026',anime.filter(x=>x.year>=2024&&!top.includes(x)));
      shelf('Plus de films',films.slice(4));
      shelf('Les incontournables',anime.filter(x=>x.year<2024&&!top.includes(x)));
    }else{
      shelf('Animes',anime);shelf('Films',films);
    }
    const n=films.length+anime.length;
    $('results').textContent=n?'':'Aucun titre avec ces filtres.';
    $('clear').hidden=!!n;
  }
  function select(item,v,button){
    if(selected===v)return;
    selected=v;
    const iframe=node('iframe','');
    const episode=v.ep?'S'+v.season+' · Épisode '+v.ep+' · ':'';
    iframe.title=item.title+' · '+episode+label(v)+' · YouTube';
    iframe.allow='encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen=true;
    iframe.referrerPolicy='strict-origin-when-cross-origin';
    iframe.src='https://www.youtube-nocookie.com/embed/'+v.id+'?playsinline=1&rel=0&hl=fr';
    $('projection').textContent='';$('projection').append(iframe);
    $('youtube').href='https://www.youtube.com/watch?v='+v.id;
    $('multiaudio').hidden=v.languages.length<2;
    const date=v.published.split('-').reverse().join('/');
    $('byline').textContent=episode+label(v)+' · '+v.channel+' · Publié sur YouTube le '+date;
    for(const b of $('editions').querySelectorAll('button'))press(b,b===button);
    $('cinema').scrollTop=0;
  }
  function launch(item,v,trigger,push=true){
    previous=trigger;selected=null;
    if(push)history.pushState({zapMovie:true},'','/?titre='+item.key+(v===item.videos[0]?'':'&video='+v.id));
    $('showTitle').textContent=item.title;
    $('genre').textContent=(item.year?'Anime · '+item.year:'Film')+' · '+item.genre;
    $('editions').textContent='';
    const groups=new Map();
    for(const version of item.videos){
      const k=epKey(version);
      if(!groups.has(k)){
        const row=node('div','episode');
        if(version.ep)row.append(node('span','', 'S'+version.season+' · Ép. '+version.ep));
        groups.set(k,row);$('editions').append(row);
      }
      const b=node('button','quiet',label(version));
      b.onclick=()=>{
        if(selected===version)return;
        history.replaceState(history.state,'','/?titre='+item.key+'&video='+version.id);
        select(item,version,b);
      };
      groups.get(k).append(b);
      if(version===v)select(item,v,b);else press(b,false);
    }
    $('cinema').hidden=false;document.body.classList.add('watching');
    $('cinema').scrollTop=0;$('return').focus({preventScroll:true});
  }
  function dismiss(){
    if(!isOpen())return;
    $('projection').textContent='';$('cinema').hidden=true;selected=null;
    document.body.classList.remove('watching');
    if(previous&&previous.isConnected)previous.focus({preventScroll:true});
  }
  function close(){
    const back=history.state?.zapMovie;
    dismiss();
    if(back)history.back();else history.replaceState(null,'','/?vue=gratuit');
  }
  function reset(){
    $('find').value='';kind='tout';lang='';render();
    history.replaceState(null,'','/?vue=gratuit');
    window.scrollTo(0,0);$('dub').focus({preventScroll:true});
  }
  function hide(){
    ++generation;dismiss();
    $('discover').hidden=true;document.body.classList.remove('discovering');
  }
  function drawLocation(){
    const q=params(),title=q.get('titre');
    const item=list.find(x=>x.key===title);
    if(item){
      const v=item.videos.find(x=>x.id===q.get('video'))||item.videos[0];
      launch(item,v,$('dub'),false);
    }else if(title)$('results').textContent='Ce titre ne figure plus dans la sélection.';
  }
  async function show(){
    const active=++generation;
    $('discover').hidden=false;document.body.classList.add('discovering');
    $('again').hidden=true;
    kind=['anime','films'].includes(params().get('vue'))?params().get('vue'):'tout';
    lang='';$('find').value='';
    if(!list){
      $('spot').hidden=true;$('results').textContent='Chargement de la sélection…';
      try{
        if(!loading)loading=fetch('/free.json',{credentials:'omit'}).then(r=>{
          if(!r.ok)throw Error('catalogue');return r.json();
        }).finally(()=>{loading=null});
        list=await loading;
        for(const x of list)x.match=norm([x.title,x.genre,x.year,...x.videos.map(v=>v.channel)].join(' '));
        const blue=list.find(x=>x.key==='blue-lock');
        artwork($('heroImage'),blue.videos[0],true);
        $('dub').onclick=()=>launch(blue,blue.videos[0],$('dub'));
        $('sub').onclick=()=>launch(blue,blue.videos[1],$('sub'));
      }catch{
        if(active!==generation)return;
        $('results').textContent='Sélection indisponible. Vérifie ta connexion.';
        $('again').hidden=false;return;
      }
    }
    if(active!==generation)return;
    render();window.scrollTo(0,0);
    (kind==='tout'?$('dub'):$('kinds').querySelector('[aria-pressed=true]')).focus({preventScroll:true});
    drawLocation();
  }
  $('again').onclick=show;
  $('find').oninput=render;
  $('clear').onclick=reset;
  for(const b of $('kinds').children)b.onclick=()=>{
    kind=b.dataset.tab;
    if(kind==='films'&&lang==='VOSTFR')lang='';
    history.replaceState(null,'','/?vue='+(kind==='tout'?'gratuit':kind));render();
    b.focus({preventScroll:true});window.scrollTo(0,0);
  };
  for(const b of $('languages').children)b.onclick=()=>{
    lang=lang===b.dataset.lang?'':b.dataset.lang;render();
    b.focus({preventScroll:true});window.scrollTo(0,0);
  };
  $('return').onclick=close;
  window.addEventListener('popstate',()=>{
    if(!visible()||!list||location.hash)return;
    dismiss();drawLocation();
  });
  return {show,hide,isOpen,visible,close,reset};
}
