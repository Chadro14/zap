// Only public, directly redistributable MP4 files. No URL comes from a
// provider's search response, a client, or a title/year approximation.
const editions=[];
const trusted=/^https:\/\/(?:upload\.wikimedia\.org\/wikipedia\/commons|archive\.org\/download)\/[\w%.-]+(?:\/[\w%.-]+)*\.mp4$/;
export function createLibrary({rows=editions,request=fetch,now=Date.now}={}){
  async function check(id){
    const matches=rows.filter(x=>x.key===id);
    if(matches.length!==1)return null;
    const item=matches[0];
    if(!trusted.test(item.url)||!item.licence||!item.evidence||!item.credit||
       item.full!==true||item.publicDistribution!==true||!item.territories?.includes('CD')||
       item.testedFrom!=='CD'||!['VF','VOSTFR','Muet'].includes(item.version)||
       !(item.expires>now())||!(item.checked<=now()&&now()-item.checked<86400000)||
       !item.etag||item.etag.startsWith('W/')||!Number.isSafeInteger(item.bytes)||item.bytes<1)return null;
    try{
      const response=await request(item.url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(5500),credentials:'omit'});
      const h=response.headers;
      if(response.status!==200||h.get('etag')!==item.etag||h.get('accept-ranges')!=='bytes'||
        Number(h.get('content-length'))!==item.bytes||!/^video\/mp4\b/i.test(h.get('content-type')||''))return null;
      return {version:item.version,credit:item.credit,url:item.url};
    }catch{return null}
  }
  return {
    check,
    async list(){
      const keys=[...new Set(rows.map(x=>x.key))],verified=[];
      for(const key of keys){
        const edition=await check(key);
        if(edition)verified.push({key,version:edition.version});
      }
      return verified;
    }
  };
}
