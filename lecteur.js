'use strict';
function player(api,disconnected){
  const $=id=>document.getElementById(id),video=$('screen'),dialog=$('viewer');
  const host=$('externalScreen');
  function guide(show){
    $('sourceHelp').hidden=!show;
    $('frameHelp').setAttribute('aria-expanded',String(show));
  }
  let previous,item,request=0,timeout,ready=false;
  const status=text=>{$('note').textContent=text};
  const format=t=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0'):'—';
  function update(){
    $('playerTime').textContent=format(video.currentTime)+' / '+format(video.duration);
    const canSeek=ready&&Number.isFinite(video.duration)&&video.duration>0;
    $('rewind').disabled=!canSeek;$('forward').disabled=!canSeek;
  }
  function pause(){
    guide(false);$('frameHelp').hidden=true;host.removeAttribute('aria-busy');
    host.textContent='';host.hidden=true;
    ready=false;clearTimeout(timeout);video.onerror=null;video.oncanplay=null;
    video.pause();video.removeAttribute('src');video.load();
    $('play').hidden=false;$('play').disabled=true;$('full').disabled=true;update();
  }
  function close(){
    ++request;pause();dialog.hidden=true;document.body.classList.remove('watching');
    if(document.fullscreenElement===video&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});
    document.querySelector('main').removeAttribute('inert');
    document.querySelector('header').removeAttribute('inert');
    if(previous&&previous.isConnected)previous.focus();
  }
  function fallback(){
    ++request;pause();$('full').disabled=true;status('Cette vidéo ne peut pas démarrer. Vérifie ta connexion ou réessaie plus tard.');
    $('retry').hidden=false;$('play').hidden=true;$('retry').focus();
  }
  function start(){
    if(!ready)return;
    const seq=request;
    try{
      const p=video.play();
      if(p&&p.catch)p.catch(()=>{if(seq===request&&video.paused&&!dialog.hidden)status('Utilise le bouton Lire pour démarrer.')});
    }catch{if(seq===request)status('Utilise le bouton Lire pour démarrer.')}
  }
  function toggle(){
    if(item.external){host.firstElementChild?.focus();return}
    if(ready){if(video.paused)start();else video.pause()}
  }
  function seek(seconds){
    if(!ready||!Number.isFinite(video.duration))return;
    video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+seconds));update();
  }
  function full(){
    if(!ready&&!item.external)return;
    try{
      const target=item.external?host.firstElementChild:video;
      if(!target)return;
      const p=document.fullscreenElement?document.exitFullscreen():
        target.requestFullscreen?target.requestFullscreen():target.webkitEnterFullscreen();
      if(p&&p.catch)p.catch(()=>status('Plein écran indisponible dans ce navigateur.'));
    }catch{status('Utilise le plein écran du lecteur.')}
  }
  $('frameHelp').onclick=()=>guide($('sourceHelp').hidden);
  $('restartFrame').onclick=()=>external(true);
  async function external(recover=false){
    const seq=++request,params=item.external;
    pause();video.hidden=true;
    const language=params.version;
    const path='Serveurs → '+(language||'version de ton choix')+' → Uqload';
    $('sourcePath').textContent=path+' (si disponible)';
    $('back').focus();
    $('play').hidden=true;$('retry').hidden=true;$('full').disabled=true;
    $('credit').textContent='Lecteur externe Frembed · Publicité possible';
    status('Ouverture du lecteur Frembed…');
    try{
      const reply=await api('frembedPlayer',null,params);
      if(seq!==request)return;
      const media=params.kind==='anime'?params.format:params.kind;
      if(!['movie','tv'].includes(media)){fallback();return}
      const expected=media==='movie'?'/embed/movie/'+params.id:
        '/embed/serie/'+params.id+'?sa='+params.season+'&epi='+params.episode;
      if(reply.path!==expected||!/^\/embed\/(?:movie\/[1-9]\d{0,9}|serie\/[1-9]\d{0,9}\?sa=\d{1,5}&epi=[1-9]\d{0,4})$/.test(expected)){
        fallback();return;
      }
      const frame=document.createElement('iframe');
      frame.title='Frembed · '+item.title;
      frame.referrerPolicy='no-referrer';
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
      frame.setAttribute('allow','fullscreen; encrypted-media; picture-in-picture; autoplay');
      frame.allowFullscreen=true;
      frame.onload=()=>{
        if(seq!==request)return;
        clearTimeout(timeout);
        // A cross-origin load can also fire for a blank page. Keep recovery available.
        host.removeAttribute('aria-busy');
        status('Dans les commandes de Frembed, choisis '+path+' si disponible, puis Lecture.');
      };
      frame.onerror=()=>{
        if(seq!==request)return;
        fallback();status('Frembed ne répond pas. Réessaie pour rouvrir ce titre.');
      };
      frame.src='https://frembed.blog'+expected;
      host.hidden=false;host.setAttribute('aria-busy','true');
      $('frameHelp').hidden=false;guide(recover);
      host.append(frame);
      $('play').disabled=false;$('play').textContent='Accéder au lecteur';$('play').hidden=false;
      $('full').disabled=false;$('retry').hidden=false;
      if(document.activeElement===$('back'))$('play').focus();
      timeout=setTimeout(()=>{
        if(seq!==request)return;
        host.removeAttribute('aria-busy');
        guide(true);
        status('Frembed tarde à répondre. Tu peux patienter ou rouvrir le lecteur.');
      },20000);
    }catch(e){
      if(seq!==request)return;
      if(e.status===401)return disconnected();
      fallback();
      if(e.status===404)status('Cette version est indisponible. Reviens à la fiche pour en choisir une autre.');
    }
  }
  async function fetchVideo(){
    if(item.external)return external();
    video.hidden=false;
    const seq=++request;
    pause();$('retry').hidden=true;
    status('Vérification de la source…');
    try{
      const reply=await api('play',null,{kind:item.kind,id:item.id});
      if(seq!==request)return;
      $('credit').textContent=reply.credit;
      video.onerror=()=>{if(seq===request)fallback()};
      video.oncanplay=()=>{
        if(seq!==request)return;
        const first=!ready;
        ready=true;clearTimeout(timeout);$('play').disabled=false;$('full').disabled=false;update();
        if(first){
          status('Utilise OK pour lire ou mettre en pause. Les touches −10 s et +10 s permettent d’avancer.');
          if(document.activeElement===$('back')||document.activeElement===$('retry'))$('play').focus();
          start();
        }
      };
      video.src=reply.url;video.load();
      timeout=setTimeout(()=>{if(!ready&&seq===request)fallback()},30000);
    }catch(e){if(seq===request){if(e.status===401)disconnected();else fallback()}}
  }
  $('back').onclick=close;
  $('retry').onclick=()=>{
    $('back').focus();
    return item.external?external(true):fetchVideo();
  };
  $('play').onclick=toggle;$('full').onclick=full;
  $('rewind').onclick=()=>seek(-10);$('forward').onclick=()=>seek(10);
  video.onplay=()=>{if(!item?.external)$('play').textContent='Pause'};
  video.onpause=()=>{if(!item?.external)$('play').textContent='Lire'};
  video.onended=()=>{if(!item?.external)$('play').textContent='Lire'};
  for(const event of ['timeupdate','durationchange','loadedmetadata','seeked'])video.addEventListener(event,update);
  function handle(e,key){
    if(item.external){
      if(e.keyCode===413||key==='MediaStop'){close();return true}
      return false;
    }
    const onScreen=document.activeElement===video||document.fullscreenElement===video;
    if(key==='MediaPlayPause'||e.keyCode===10252||(onScreen&&(key===' '||key==='Enter')))toggle();
    else if(e.keyCode===415||key==='MediaPlay')start();
    else if(e.keyCode===19||key==='MediaPause')video.pause();
    else if(e.keyCode===413||key==='MediaStop')close();
    else if([412,417].includes(e.keyCode)||(onScreen&&['ArrowLeft','ArrowRight'].includes(key)))seek(e.keyCode===412||key==='ArrowLeft'?-10:10);
    else return false;
    return true;
  }
  return {close,handle,open(row,button){
    for(const key of ['rewind','forward','playerTime'])$(key).hidden=!!row.external;
    dialog.setAttribute('data-playback',row.external?'external':'native');
    previous=button;item=row;$('play').textContent='Lire';dialog.hidden=false;document.body.classList.add('watching');
    document.querySelector('main').setAttribute('inert','');
    document.querySelector('header').setAttribute('inert','');
    $('film').textContent=row.title;$('credit').textContent='';$('back').focus();fetchVideo();
  }};
}
