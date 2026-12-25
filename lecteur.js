'use strict';
function player(api,disconnected,bookmark,saved) {
  const $=id=>document.getElementById(id), video=$('screen'), dialog=$('viewer');
  let previous,item,request=0,sources=[],timeout,selected=0;
  function pause(){
    clearTimeout(timeout);video.onerror=null;video.oncanplay=null;
    video.pause();video.removeAttribute('src');video.load();
  }
  function close(){
    ++request;pause();sources=[];dialog.hidden=true;document.body.classList.remove('watching');
    if(previous && previous.isConnected)previous.focus();
  }
  function status(message){$('note').textContent=message}
  function name(){ $('save').textContent=saved.has(item.id)?'✓ Dans ma liste':'+ Ma liste' }
  function fallback(){
    pause();
    status('Source indisponible ou format incompatible. Pour le MP4 sur WhatsApp, écris .mp4 '+item.code+' à Sayuri.');
    $('retry').hidden=false;$('retry').textContent='Réessayer';$('play').hidden=true;
    $('retry').focus();
  }
  function select(i) {
    pause();
    if(!sources[i])return fallback();
    selected=i;
    $('retry').hidden=sources.length<2;$('retry').textContent='Autre source';
    $('play').hidden=false;
    status('Chargement…');
    const seq=request;
    video.onerror=()=>{if(seq===request) select(i+1)};
    video.oncanplay=()=>{clearTimeout(timeout);status('MP4 sur WhatsApp · .mp4 '+item.code)};
    video.src=sources[i];
    video.load();
    timeout=setTimeout(()=>{if(video.readyState<2 && seq===request)select(i+1)},40000);
    video.play().catch(()=>{if(seq===request && video.readyState<3)status('Appuie sur Lire pour lancer le film.')});
  }
  async function fetchVideo(){
    const seq=++request;
    pause();sources=[];$('retry').hidden=true;$('play').hidden=true;
    status('Vérification de la source…');
    try{
      const reply=await api('/play/'+item.id);
      if(seq!==request)return;
      sources=reply.streams;
      if(!video.canPlayType('video/webm; codecs="vp9"'))sources.sort((a,b)=>Number(/\.mp4$/i.test(b))-Number(/\.mp4$/i.test(a)));
      select(0);$('play').focus();
    }catch(e){if(seq===request){if(e.status===401)disconnected();else fallback()}}
  }
  $('back').onclick=close;
  $('retry').onclick=()=>$('retry').textContent==='Réessayer'?fetchVideo():select((selected+1)%sources.length);
  $('play').onclick=()=>{if(video.paused)video.play().catch(()=>status('Utilise les commandes du lecteur ou essaie une autre source.'));else video.pause()};
  video.onplay=()=>{$('play').textContent='Pause'};
  video.onpause=()=>{$('play').textContent='Lire'};
  $('save').onclick=()=>{bookmark(item.id);name()};
  return {close,open(row,button){
    previous=button;item=row;dialog.hidden=false;document.body.classList.add('watching');
    $('film').textContent=row.title+(row.subtitle?' · '+row.subtitle:'');
    $('credit').textContent=row.credit;name();$('back').focus();fetchVideo();
  }};
}
