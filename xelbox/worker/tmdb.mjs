// Optional localized metadata. The bearer stays on the server.
export async function localize(item,token,request=fetch){
  if(!token||!['movie','tv'].includes(item.kind)||!/^[1-9]\d{0,9}$/.test(item.id))return item;
  try{
    const res=await request('https://api.themoviedb.org/3/'+item.kind+'/'+item.id+'?language=fr-FR',{
      headers:{accept:'application/json',authorization:'Bearer '+token},
      redirect:'error',credentials:'omit',signal:AbortSignal.timeout(3500)
    });
    if(!res.ok)return item;
    const doc=await res.json();
    if(String(doc.id)!==item.id)return item;
    const desc=typeof doc.overview==='string'?doc.overview.trim().slice(0,1200):'';
    const genres=Array.isArray(doc.genres)?doc.genres.map(x=>x?.name).filter(x=>typeof x==='string').slice(0,6):[];
    const title=doc.title||doc.name;
    return {...item,...(typeof title==='string'&&title?{title:title.slice(0,170)}:{}),
      ...(desc?{overview:desc}:{}),...(genres.length?{genres}:{})};
  }catch{return item}
}
