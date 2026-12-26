'use strict';
function player(api,disconnected){
  const $=id=>document.getElementById(id),video=$('screen'),dialog=$('viewer');
  let previous,item,request=0,timeout;
  const status=text=>{$('note').textContent=text};
  function pause(){
    clearTimeout(timeout);video.onerror=null;video.oncanplay=null;
    video.pause();video.removeAttribute('src');video.load();
  }
  function close(){
    ++request;pause();dialog.hidden=true;document.body.classList.remove('watching');
    document.querySelector('main').removeAttribute('inert');
    document.querySelector('header').removeAttribute('inert');
    if(previous&&previous.isConnected)previous.focus();
  }
  function fallback(){
    ++request;pause();status('Cette vidéo ne peut pas démarrer. Vérifie ta connexion ou réessaie plus tard.');
    $('retry').hidden=false;$('play').hidden=true;$('retry').focus();
  }
  function start(){
    const p=video.play();
    if(p&&p.catch)p.catch(()=>{if(video.paused&&!dialog.hidden)status('Utilise le bouton Lire pour démarrer.')});
  }
  function toggle(){if(video.paused)start();else video.pause()}
  function full(){
    try{
      const p=document.fullscreenElement?document.exitFullscreen():
        video.requestFullscreen?video.requestFullscreen():video.webkitEnterFullscreen();
      if(p&&p.catch)p.catch(()=>status('Plein écran indisponible dans ce navigateur.'));
    }catch{status('Utilise le plein écran du lecteur.')}
  }
  async function fetchVideo(){
    const seq=++request;
    pause();$('retry').hidden=true;$('play').hidden=true;
    status('Vérification de la source…');
    try{
      const reply=await api('play',null,{kind:item.kind,id:item.id});
      if(seq!==request)return;
      $('credit').textContent=reply.credit;
      $('play').hidden=false;$('play').focus();
      video.onerror=()=>{if(seq===request)fallback()};
      video.oncanplay=()=>{clearTimeout(timeout);status('← 10 s · OK pour lire ou mettre en pause · 10 s →')};
      video.src=reply.url;video.load();
      timeout=setTimeout(()=>{if(video.readyState<2&&seq===request)fallback()},30000);
      start();
    }catch(e){if(seq===request){if(e.status===401)disconnected();else fallback()}}
  }
  $('back').onclick=close;$('retry').onclick=fetchVideo;
  $('play').onclick=toggle;$('full').onclick=full;
  video.onplay=()=>{$('play').textContent='Pause'};
  video.onpause=()=>{$('play').textContent='Lire'};
  function handle(e){
    const onScreen=document.activeElement===video||document.activeElement===$('play')||document.fullscreenElement===video;
    if(e.key==='MediaPlayPause'||e.keyCode===10252||(onScreen&&(e.key===' '||e.key==='Enter')))toggle();
    else if(e.keyCode===415||e.key==='MediaPlay')start();
    else if(e.keyCode===19||e.key==='MediaPause')video.pause();
    else if(e.keyCode===413||e.key==='MediaStop')close();
    else if([412,417].includes(e.keyCode)||(onScreen&&['ArrowLeft','ArrowRight'].includes(e.key))){
      if(Number.isFinite(video.duration))video.currentTime=Math.max(0,Math.min(video.duration,
        video.currentTime+(e.keyCode===412||e.key==='ArrowLeft'?-10:10)));
    }else return false;
    return true;
  }
  return {close,handle,open(row,button){
    previous=button;item=row;dialog.hidden=false;document.body.classList.add('watching');
    document.querySelector('main').setAttribute('inert','');
    document.querySelector('header').setAttribute('inert','');
    $('film').textContent=row.title;$('credit').textContent='';$('back').focus();fetchVideo();
  }};
}
