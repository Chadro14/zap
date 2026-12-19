'use strict'
let titres=[]
let online=false
let activeRequest
const $=id=>document.getElementById(id)
const labels={home:'Accueil',films:'Films',series:'Séries',anime:'Animés',saved:'Ma liste',search:'Recherche'}
const providers={youtube:'YouTube',peertube:'PeerTube',wikimedia:'Wikimedia'}
const kinds={film:'Film',court:'Court métrage',film_anime:'Film d’animation',serie:'Série',anime:'Animé',animation:'Épisode'}
const names={ok:'Image et voix françaises',blocked:'Lecture impossible',other:'Autre langue'}
const first=w=>w.parts[0].sources[0]
const byId=id=>titres.find(w=>w.id===id)
const heard=w=>w.parts.every(p=>p.sources.some(s=>s.audioAt!=null))
const certain=w=>w.parts.every(p=>p.sources.some(s=>essais[s.url]?.result==='ok'))
const news=['plaine','martiens','bouh','ireams']
const featured=[
  ['ada','Animation','Une jeune bricoleuse découvre que l’inventeur le plus puissant de la ville peut contrôler son skateboard à distance. Elle décide de reprendre la main.'],
  ['plaine','Documentaire','À Marseille, les habitants de la Plaine se mobilisent pour défendre leur place face à un projet de rénovation.'],
  ['martiens','Science-fiction','Pour redonner le sourire aux enfants de Mars, deux Martiens partent sur Terre à la recherche du père Noël.'],
  ['pepper','Animation','Au marché, Pepper croise Safran. Cette rencontre lui rappelle qu’elle a encore quelques devoirs de sorcière à accomplir.']
]
let page='home',slide=0,filter='',order='',timer
function read(key,fallback){
  try{return JSON.parse(localStorage.getItem('zap.'+key))||fallback}catch{return fallback}
}
const stored=read('list',[]),previous=read('essais',{})
const saved=new Set(Array.isArray(stored)?stored:[]),essais=typeof previous==='object'?previous:{}
function write(key,data){
  try{localStorage.setItem('zap.'+key,JSON.stringify(data));return true}catch{return false}
}
function node(tag,text='',cls=''){
  const n=document.createElement(tag)
  if(cls)n.className=cls
  if(text)n.textContent=text
  return n
}
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const use=document.createElementNS(svg.namespaceURI,'use')
  svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true')
  use.setAttribute('href','#i-'+name);svg.append(use)
  return svg
}
function button(text,handler,cls='',symbol='',label=''){
  const b=node('button',text,cls)
  if(symbol)b.prepend(icon(symbol))
  if(label)b.setAttribute('aria-label',label)
  b.type='button';b.onclick=handler
  return b
}
function link(title,url){
  const a=node('a',title+' →')
  a.href=url;a.target='_blank';a.rel='noopener noreferrer'
  return a
}
function picture(url,cls,priority=false){
  const img=node('img','',cls)
  img.alt='';img.loading=priority?'eager':'lazy'
  if(priority)img.fetchPriority='high'
  img.onerror=()=>img.hidden=true
  img.src=url
  return img
}
function time(s){
  const min=Math.max(1,Math.round(s/60))
  return min>=60?Math.floor(min/60)+' h '+(min%60?String(min%60).padStart(2,'0'):''):min+' min'
}
function offset(s){
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
function toast(msg){
  clearTimeout(timer);$('message').textContent=msg
  timer=setTimeout(()=>$('message').textContent='',2900)
}
function bookmark(w){
  const b=button('',()=>{
    saved.has(w.id)?saved.delete(w.id):saved.add(w.id)
    const ok=write('list',[...saved])
    refresh()
    if(page==='saved')draw()
    if(page==='home')hero()
    if(!ok)b.title='Préférences temporaires'
    if(!$('modal').open)toast(!ok?'Liste temporaire sur ce navigateur':saved.has(w.id)?'Ajouté à ma liste':'Retiré de ma liste')
  },'secondary')
  function refresh(){
    const on=saved.has(w.id)
    b.setAttribute('aria-pressed',String(on))
    b.replaceChildren(icon(on?'check':'plus'),on?'Dans ma liste':'Ma liste')
  }
  refresh()
  return b
}
function step(n){
  slide=(slide+n+featured.length)%featured.length
  hero()
}
function hero(){
  const [id,kind,summary]=featured[slide],w=byId(id)
  const body=node('div','','featureText'),meta=node('div','','meta')
  meta.append(...[kind,time(first(w).seconds),providers[first(w).provider]].map(s=>node('span',s)))
  const actions=node('div','','actions')
  actions.append(button('Regarder',()=>detail(w),'cta','play'),bookmark(w))
  body.append(node('div','À la une','overline'),node('h1',w.title),meta,node('p',summary),actions)
  const controls=node('div','','switch'),dots=node('div','','dots')
  featured.forEach(([key],i)=>{
    const dot=button('',()=>{slide=i;hero()},'','',byId(key).title)
    dot.setAttribute('aria-current',String(slide===i));dots.append(dot)
  })
  controls.append(dots,button('',()=>step(-1),'round','left','Titre précédent'),button('',()=>step(1),'round','right','Titre suivant'))
  $('feature').replaceChildren(picture(w.pic,'cover',true),body,controls)
}
function card(w){
  const s=first(w),art=node('span','','artwork'+(s.provider==='youtube'?' yt':''))
  const b=button('',()=>detail(w),'card')
  const badge=w.format==='anime'?'Saison 1':w.id==='share-alike'?'9 épisodes':w.id==='noob'?'Intégrale':time(s.seconds)
  const fallback=node('span',w.title,'fallback')
  fallback.setAttribute('aria-hidden','true')
  const thumb=picture(w.pic,'')
  thumb.onload=()=>{fallback.hidden=true}
  art.append(fallback,thumb,node('span',badge,'runtime'))
  if(certain(w))art.append(node('span','Testé ici','corner'))
  b.title=w.title
  const note=w.id==='ireams'?'Multilingue':w.id==='pepper'?'Épisode 3':heard(w)?'Français entendu':'À tester'
  b.append(art,node('b',w.title),node('small',providers[s.provider]+' · '+note))
  return b
}
function shelf(title,list){
  list=list.filter(Boolean)
  if(!list.length)return
  const section=node('section','','shelf'),top=node('div','','caption')
  const row=node('div','','cards scroll'),controls=node('div','','controls')
  function move(dir){
    const diff=row.scrollWidth-row.clientWidth
    const x=dir>0&&row.scrollLeft>=diff-4?0:dir<0&&row.scrollLeft<=4?diff:row.scrollLeft+dir*row.clientWidth*.85
    row.scrollTo({left:x})
  }
  controls.append(button('',()=>move(-1),'round','left','Précédents · '+title),button('',()=>move(1),'round','right','Suivants · '+title))
  top.append(node('h2',title),controls)
  row.append(...list.map(card));section.append(top,row)
  $('catalog').append(section)
  const resize=()=>controls.hidden=row.scrollWidth<=row.clientWidth+2
  resize();observer.observe(row)
}
const observer=new ResizeObserver(entries=>{
  for(const {target} of entries)target.previousElementSibling.lastElementChild.hidden=target.scrollWidth<=target.clientWidth+2
})
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/['’]/g,' ')
function select(label,items,value,change){
  const s=node('select')
  s.setAttribute('aria-label',label)
  for(const [key,text] of items)s.append(new Option(text,key))
  s.value=value;s.onchange=()=>change(s.value)
  return s
}
function draw(){
  observer.disconnect()
  const root=$('catalog')
  root.replaceChildren()
  $('feature').hidden=page!=='home'
  $('searchBar').hidden=page!=='search'
  for(const n of document.querySelectorAll('nav button')){
    if(n.dataset.page===page)n.setAttribute('aria-current','page')
    else n.removeAttribute('aria-current')
  }
  if(page==='home'){
    hero()
    shelf('À découvrir en français',['martiens','pepper','pt-1','plaine','share-alike','bouh','ada','ireams'].map(byId))
    shelf('Animés et films d’animation',['titans','cites-or','olive-1','olive-2','olive-3','olive-4','ada'].map(byId))
    shelf('Documentaires',['bouh','pt-4','pt-2','ireams','pt-6','plaine','pt-5','pt-3'].map(byId))
    shelf('Séries intégrales',['share-alike','noob'].map(byId))
    shelf('Films à tester sur YouTube',titres.filter(w=>first(w).provider==='youtube'&&w.format==='film'))
    return
  }
  const q=normalize($('query').value.trim())
  let list=titres.filter(w=>{
    if(page==='films')return ['court','film','film_anime'].includes(w.format)
    if(page==='anime')return ['animation','anime','film_anime','court'].includes(w.format)
    if(page==='series')return w.format==='serie'
    if(page==='saved')return saved.has(w.id)
    return normalize([w.title,w.note,first(w).author,providers[first(w).provider]].join(' ')).includes(q)
  }).filter(w=>filter==='heard'?heard(w):filter==='new'?news.includes(w.id):filter==='tried'?certain(w):true)
  if(order==='az')list.sort((a,b)=>a.title.localeCompare(b.title,'fr'))
  else list.sort((a,b)=>Number(heard(b))-Number(heard(a)))
  const tools=node('div','','tools')
  tools.append(select('Filtrer',[['','Tous les titres'],['heard','Français entendu'],['new','4 nouveautés'],['tried','Testés ici']],filter,v=>{filter=v;draw()}),
    select('Trier',[['','Sélection'],['az','De A à Z']],order,v=>{order=v;draw()}))
  const top=node('div','','topline')
  top.append(node('h2',labels[page]+' · '+list.length),tools)
  root.append(top)
  if(!list.length){
    root.append(node('p',page==='saved'&&!saved.size?'Ajoute des titres depuis leur fiche pour les retrouver ici.':'Aucun titre pour cette sélection.'))
    return
  }
  const grid=node('div','','cards');grid.append(...list.map(card))
  root.append(grid)
}
function go(target){
  page=target;filter=order='';$('query').value=''
  draw();window.scrollTo(0,0)
  if(target==='search')$('query').focus()
}
function modal(title){
  $('title').textContent=title
  $('content').replaceChildren()
  $('modal').showModal();$('modal').scrollTop=0
  return $('content')
}
const labelsCheck={
  metadata:'Fiche disponible',
  unknown:'Vérification indisponible · lecteur de secours',
  unavailable:'Indisponible chez le fournisseur',
  excluded:'Diffusion exclue en RDC',
  review:'Vidéo modifiée · vérification nécessaire'
}
const allowed=source=>!['unavailable','excluded','review'].includes(source.check?.status)
function stopRequest(){
  activeRequest?.abort()
  activeRequest=null
}
function detail(w){
  const content=modal(w.title)
  const line=node('div','','topline'),choices=node('div','','actions'),box=node('div')
  line.append(node('span',w.note),bookmark(w));content.append(line)
  let part=w.parts[0]
  async function selectPart(index){
    stopRequest()
    part=w.parts[index]
    choices.replaceChildren()
    box.replaceChildren(node('p','Vérification du lecteur…'))
    if(online){
      const ctrl=new AbortController()
      activeRequest=ctrl
      try {
        const response=await fetch('/api/titres/'+encodeURIComponent(w.id)+'/parties/'+(index+1),{
          signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(8500)])
        })
        if(response.status===404){
          if(!ctrl.signal.aborted)box.replaceChildren(node('p','Cette partie a été retirée du catalogue.'))
          return
        }
        if(!response.ok)throw Error('API indisponible')
        const fresh=await response.json()
        if(ctrl.signal.aborted)return
        if(fresh.id!==w.id||fresh.number!==index+1||!fresh.sources?.length)throw Error('Fiche incorrecte')
        // Les URL de lecture doivent rester celles de la fiche chargée.
        part={...part,sources:part.sources.map(source=>{
          const state=fresh.sources.find(v=>v.url===source.url&&v.player===source.player)?.check
          return {...source,check:state||{status:'review'}}
        })}
      }catch{
        if(ctrl.signal.aborted)return
        part={...part,sources:part.sources.map(s=>({...s,check:{status:'unknown'}}))}
      }
    }
    choose(part.sources.find(s=>s.check?.status==='metadata')||part.sources.find(allowed)||part.sources[0])
  }
  if(w.parts.length>1)content.append(select('Programme',w.parts.map((p,i)=>[String(i),p.name]),'0',value=>{
    selectPart(Number(value))
  }))
  content.append(choices,box)
  function choose(s){
    choices.replaceChildren()
    if(part.sources.length>1)for(const [i,x] of part.sources.entries()){
      choices.append(button(providers[x.provider]+(w.id==='bouh'?' '+(i+1):''),()=>choose(x),x===s?'cta':'secondary'))
    }
    const stage=node('div','','stage'),actions=node('div','','actions'),result=node('p')
    const status=s.check?.status || 'unknown'
    const note=labelsCheck[status]||labelsCheck.unknown
    if(!allowed(s)){
      box.replaceChildren(node('p',note),link('Fiche du fournisseur',s.url))
      return
    }
    const media=node(s.provider==='wikimedia'?'video':'iframe')
    media.title=w.title+' · '+part.name
    if(s.provider==='wikimedia'){media.controls=true;media.playsInline=true;media.preload='metadata'}
    else{media.allowFullscreen=true;media.allow='fullscreen; encrypted-media; picture-in-picture'}
    if(s.provider==='youtube'&&location.protocol==='file:'){
      const msg=node('p','Sur ce fichier local, ouvre YouTube pour regarder. Le lecteur intégré nécessite un site HTTP ou HTTPS.')
      stage.className='';stage.append(msg,link('Ouvrir YouTube',s.url))
    }else{media.src=s.player;stage.append(media)}
    const info=w.id==='ireams'?'Multilingue · français entendu vers '+offset(s.audioAt):s.audioAt!=null?'Français entendu vers '+offset(s.audioAt):s.provider==='youtube'?s.language+' · Démarrage non confirmé':'Version alternative · audio à vérifier'
    const credits=node('p',s.author+' · '+s.license)
    const links=node('div')
    links.append(link('Voir sur '+providers[s.provider],s.url))
    if(s.credits)links.append(link('Crédits',s.credits))
    if(s.licenseUrl)links.append(link('Licence',s.licenseUrl))
    const update=()=>{
      const trial=essais[s.url]
      result.textContent=trial?'Mon essai · '+names[trial.result]:'Depuis la RDC, lance le lecteur et vérifie les voix. Le résultat reste sur ton appareil.'
      actions.replaceChildren()
      for(const [key,text] of Object.entries(names))actions.append(button(text,()=>{
        essais[s.url]={title:w.title,part:part.name,result:key,date:new Date().toISOString()}
        save()
      },trial?.result===key?'cta':'secondary'))
      if(trial)actions.append(button('Effacer',()=>{delete essais[s.url];save()},'secondary'))
    }
    function save(){
      const ok=write('essais',essais)
      update();draw()
      if(!ok)result.textContent+=' · Sauvegarde temporaire'
    }
    box.replaceChildren(stage,node('small',note+' · '+providers[s.provider]+' · '+time(s.seconds)+' · '+info),credits,links,node('h3','Essai en RDC'),result,actions)
    update()
  }
  selectPart(0)
}
function about(){
  const content=modal('Essais en RDC')
  const tested=titres.filter(certain).length
  const notes=[
    ['Catalogue',online?'Le catalogue provient de l’API Zap. Une fiche disponible ne garantit ni la lecture ni la langue.':'Version locale. Les lecteurs externes nécessitent Internet.'],
    ['Sur cet appareil',tested+' programme(s) avec image et voix françaises signalées pour chaque partie. Pour une série, vérifie chaque épisode.'],
    ['Langue et territoire','Français entendu indique un court passage écouté. Certains films sont multilingues. Les lecteurs restent à contrôler depuis la RDC.'],
    ['Qui diffuse les vidéos ?','Les vidéos sont lues par les hébergeurs. Les images et lecteurs externes peuvent transmettre des informations techniques à ces services. Les favoris et essais restent dans le navigateur.'],
    ['Droits','Aucune publicité sur cette version. Les autorisations de diffusion commerciale et les droits sur les doublages restent à vérifier.']
  ]
  for(const [h,p] of notes)content.append(node('h3',h),node('p',p))
  content.append(link('Bilan des sources','https://github.com/Chadro14/zap/blob/main/SOURCES.md'))
  const actions=node('div','','actions')
  actions.append(button('Exporter mes essais',()=>{
    const a=node('a')
    a.download='Zap-essais-RDC.json'
    a.href=URL.createObjectURL(new Blob([JSON.stringify({country:'CD',method:'déclaration locale',names,essais},null,2)],{type:'application/json'}))
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
  },'secondary'))
  content.append(actions)
}
$('brand').onclick=()=>go('home')
$('region').onclick=$('about').onclick=about
$('close').onclick=()=>$('modal').close()
$('modal').onclose=()=>{stopRequest();$('content').replaceChildren()}
$('query').oninput=draw
$('query').onkeydown=e=>{if(e.key==='Escape')go('home')}
$('clear').onclick=()=>go('home')
$('searchButton').onclick=()=>go('search')
document.querySelectorAll('nav button').forEach(n=>n.onclick=()=>go(n.dataset.page))
function loadLocal(){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='catalogue.js'
    script.onload=()=>resolve(globalThis.zapCatalogue)
    script.onerror=()=>reject(Error('Catalogue absent'))
    document.head.append(script)
  })
}
async function init(){
  const buttons=[...document.querySelectorAll('header button,footer button')]
  buttons.forEach(b=>b.disabled=true)
  $('feature').hidden=true
  $('catalog').replaceChildren(node('p','Chargement du catalogue…'))
  try {
    if(location.protocol==='file:')throw Error('Fichier local')
    const response=await fetch('/api/catalogue',{signal:AbortSignal.timeout(3500)})
    if(!response.ok)throw Error('API indisponible')
    const payload=await response.json()
    if(!Array.isArray(payload.items)||!payload.items.length||
        !featured.every(([id])=>payload.items.some(w=>id===w.id)))throw Error('Catalogue incomplet')
    titres=payload.items
    online=true
  }catch{
    try{titres=await loadLocal()}catch{
      $('connection').textContent='Hors connexion'
      $('catalog').replaceChildren(node('p','Impossible de charger le catalogue.'),
        button('Réessayer',()=>location.reload(),'secondary'))
      return
    }
  }
  $('connection').textContent=online?'API connectée':'Catalogue local'
  buttons.forEach(b=>b.disabled=false)
  draw()
}
init()
