'use strict'
// Chaque ouverture a ses propres timers et écouteurs. Le SDK YouTube est partagé.
globalThis.ZapPlayer = (()=>{
  const failureMessages={
    2:'Identifiant YouTube incorrect.',
    5:'Ce navigateur ne parvient pas à lire la vidéo YouTube.',
    100:'Cette vidéo YouTube a été supprimée ou rendue privée.',
    101:'Le propriétaire refuse la lecture intégrée.',
    150:'Le propriétaire refuse la lecture intégrée.',
    153:'YouTube ne reconnaît pas l’origine du lecteur.'
  }
  let sdk
  function youtube(){
    if(window.YT?.Player)return Promise.resolve(window.YT)
    if(sdk)return sdk
    sdk=new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      const previous=window.onYouTubeIframeAPIReady
      const timer=setTimeout(()=>finish(false),18000)
      let done=false
      function finish(ok){
        if(done)return
        done=true
        clearTimeout(timer)
        if(window.onYouTubeIframeAPIReady===ready)window.onYouTubeIframeAPIReady=previous
        if(ok)resolve(window.YT)
        else{script.remove();reject(Error('YouTube indisponible'))}
      }
      function ready(){
        finish(Boolean(window.YT?.Player))
        if(typeof previous==='function')previous()
      }
      window.onYouTubeIframeAPIReady=ready
      script.src='https://www.youtube.com/iframe_api'
      script.async=true
      script.onerror=()=>finish(false)
      document.head.append(script)
    }).catch(err=>{sdk=null;throw err})
    return sdk
  }

  function eligible(s){
    return !['unavailable','excluded','review'].includes(s.check?.status) && s.check?.region!=='excluded'
  }
  function next(sources,used){
    const available=sources.filter(s=>eligible(s)&&!used.has(s.player))
    return available.find(s=>s.check?.status==='metadata')||available[0]
  }

  // Une attente de clic, une pause ou un onglet masqué ne sont pas des pannes.
  function monitor(report,fail){
    let timer,started=false,requested=false,stopped=false,loading=true,waiting=false
    function disarm(){clearTimeout(timer);timer=undefined}
    function error(reason){
      if(stopped)return
      stopped=true
      disarm()
      fail(reason,requested&&!started)
    }
    function arm(){
      if(timer!==undefined||started||stopped||document.hidden||(!loading&&!waiting))return
      timer=setTimeout(()=>error(loading?'Le lecteur ne répond pas.':'La vidéo ne démarre pas.'),loading?22000:15000)
    }
    function ready(){
      if(!loading||stopped)return
      loading=false
      disarm()
      if(!waiting)report('Lecteur prêt · appuie sur Lecture.')
      arm()
    }
    function pending(){
      if(stopped)return
      if(started){if(!requested)report('Lecture en cours.');requested=true;return}
      if(loading){disarm();loading=false}
      requested=true
      if(!waiting)report('Démarrage de la vidéo…')
      waiting=true
      arm()
    }
    function tick(position){
      if(!waiting||started||stopped||!(position>0.2))return
      started=true
      waiting=false
      disarm()
      report('Lecture démarrée.')
    }
    function pause(text='Lecture en pause.'){
      if(stopped)return
      requested=loading=waiting=false
      disarm()
      report(text)
    }
    function visibility(){if(document.hidden)disarm();else arm()}
    document.addEventListener('visibilitychange',visibility)
    arm()
    return {ready,pending,tick,pause,error,stop(){
      stopped=true
      disarm()
      document.removeEventListener('visibilitychange',visibility)
    }}
  }

  function mount(media,source,report,fail,resume=false){
    let active=true,player,poll
    const url=new URL(source.player)
    const events=new AbortController()
    const on=(target,name,handler)=>target.addEventListener(name,handler,{signal:events.signal})
    const watch=monitor(report,fail)
    const blocked=()=>watch.pause('Appuie sur Lecture pour démarrer.')
    const failed=()=>watch.error('Chargement du lecteur impossible.')
    on(media,'error',failed)
    if(source.provider==='youtube'){
      url.searchParams.set('enablejsapi','1')
      url.searchParams.set('origin',location.origin)
      url.searchParams.set('playsinline','1')
      url.searchParams.set('hl','fr')
      media.src=url.href
      youtube().then(YT=>{
        if(!active)return
        const progress=target=>{
          if(!active)return
          const pos=target.getCurrentTime?.()
          watch.tick(pos)
          if(pos>0.2)clearInterval(poll)
        }
        player=new YT.Player(media,{events:{
          onReady(e){
            if(!active)return
            watch.ready()
            if(resume){watch.pending();e.target.playVideo()}
          },
          onStateChange(e){
            if(!active)return
            const state=YT.PlayerState
            if(e.data===state.BUFFERING||e.data===state.PLAYING){
              watch.pending()
              clearInterval(poll)
              poll=setInterval(()=>progress(e.target),500)
              progress(e.target)
            }else if(e.data===state.PAUSED||e.data===state.ENDED){
              clearInterval(poll)
              watch.pause(e.data===state.ENDED?'Lecture terminée.':'Lecture en pause.')
            }
          },
          onAutoplayBlocked:blocked,
          onError(e){
            if(active)watch.error((failureMessages[e.data]||'Erreur du lecteur YouTube.')+' (YouTube '+e.data+')')
          }
        }})
      }).catch(()=>{if(active)watch.error('API du lecteur YouTube indisponible.')})
    }else if(source.provider==='peertube'){
      url.searchParams.set('api','1')
      if(resume)url.searchParams.set('autoplay','1')
      // Le protocole PeerTube lie le canal à l’iframe et à son origine exacte.
      on(window,'message',e=>{
        if(e.origin!==url.origin||e.source!==media.contentWindow||!active)return
        let packet
        try{packet=typeof e.data==='string'?JSON.parse(e.data):e.data}catch{return}
        const value=packet?.params
        switch(packet?.method){
          case 'peertube::__ready':
            if(value?.type==='publish-request')e.source.postMessage(JSON.stringify({
              method:'peertube::__ready',params:{type:'publish-reply',publish:[]}
            }),url.origin)
            break
          case 'peertube::ready': if(value===true)watch.ready();break
          case 'peertube::playbackStatusChange':
          case 'peertube::playbackStatusUpdate': {
            const state=value?.playbackState||value
            if(state==='playing'||state==='buffering'){watch.pending();watch.tick(value?.position)}
            else if(state==='paused'||state==='ended')watch.pause(state==='ended'?'Lecture terminée.':'Lecture en pause.')
            break
          }
          case 'peertube::error': failed();break
        }
      })
      media.src=url.href
    }else{
      on(media,'loadedmetadata',watch.ready)
      on(media,'play',watch.pending)
      on(media,'playing',watch.pending)
      on(media,'timeupdate',()=>watch.tick(media.currentTime))
      on(media,'pause',()=>watch.pause(media.ended?'Lecture terminée.':'Lecture en pause.'))
      media.src=url.href
      if(resume)media.play().catch(err=>{
        if(active&&err.name==='NotAllowedError')blocked()
        else if(active&&err.name!=='AbortError')failed()
      })
    }
    return ()=>{
      active=false
      events.abort()
      watch.stop()
      clearInterval(poll)
      try{player?.destroy()}catch{/* l’iframe a pu être supprimée */}
      if(source.provider==='wikimedia'){media.pause();media.removeAttribute('src');media.load()}
      media.remove()
    }
  }
  return {eligible,next,monitor,mount}
})()
