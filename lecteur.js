'use strict';
function player(api,disconnected){
  const $=id=>document.getElementById(id),video=$('screen'),dialog=$('viewer');
  let previous,item,request=0,timeout,ready=false;
  const status=text=>{$('note').textContent=text};
  const format=t=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0'):'—';
  function update(){
    $('playerTime').textContent=format(video.currentTime)+' / '+format(video.duration);
    const canSeek=ready&&Number.isFinite(video.duration)&&video.duration>0;
    $('rewind').disabled=!canSeek;$('forward').disabled=!canSeek;
  }
  function pause(){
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
    ++request;pause();status('Cette vidéo ne peut pas démarrer. Vérifie ta connexion ou réessaie plus tard.');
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
  function toggle(){if(ready){if(video.paused)start();else video.pause()}}
  function seek(seconds){
    if(!ready||!Number.isFinite(video.duration))return;
    video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+seconds));update();
  }
  function full(){
    if(!ready)return;
    try{
      const p=document.fullscreenElement?document.exitFullscreen():
        video.requestFullscreen?video.requestFullscreen():video.webkitEnterFullscreen();
      if(p&&p.catch)p.catch(()=>status('Plein écran indisponible dans ce navigateur.'));
    }catch{status('Utilise le plein écran du lecteur.')}
  }
  async function fetchVideo(){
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
  $('back').onclick=close;$('retry').onclick=()=>{$('back').focus();fetchVideo()};
  $('play').onclick=toggle;$('full').onclick=full;
  $('rewind').onclick=()=>seek(-10);$('forward').onclick=()=>seek(10);
  video.onplay=()=>{$('play').textContent='Pause'};
  video.onpause=()=>{$('play').textContent='Lire'};
  video.onended=()=>{$('play').textContent='Lire'};
  for(const event of ['timeupdate','durationchange','loadedmetadata','seeked'])video.addEventListener(event,update);
  function handle(e,key){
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
    previous=button;item=row;$('play').textContent='Lire';dialog.hidden=false;document.body.classList.add('watching');
    document.querySelector('main').setAttribute('inert','');
    document.querySelector('header').setAttribute('inert','');
    $('film').textContent=row.title;$('credit').textContent='';$('back').focus();fetchVideo();
  }};
}
