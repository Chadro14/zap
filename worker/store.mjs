import {get, put, BlobPreconditionFailedError} from '@vercel/blob';

export function stop(status,code){throw Object.assign(new Error(code),{status,code})}

// Never cache a revocable session. A stale write must not revive a revoked session.
export function privateStore({read=get,write=put}={}){
  async function load(key){
    const row=await read(key,{access:'private',useCache:false});
    if(row===null)return null;
    if(row?.statusCode!==200||!row.blob?.etag)stop(503,'storage');
    return {etag:row.blob.etag,value:await new Response(row.stream).json()};
  }
  return {
    async read(key){return (await load(key))?.value??null},
    async update(key,change){
      for(let attempt=0;attempt<4;attempt++){
        const entry=await load(key);
        const data=change(entry?.value??null);
        try{
          await write(key,JSON.stringify(data),{
            access:'private',contentType:'application/json',addRandomSuffix:false,
            ...(key.startsWith('accounts/')?{}:{ttlDays:1}),
            ...(entry?{allowOverwrite:true,ifMatch:entry.etag}:{allowOverwrite:false})
          });
          return data;
        }catch(error){
          if(error instanceof BlobPreconditionFailedError)continue;
          // A concurrent registration may have won a create-only write.
          if(!entry && await load(key))continue;
          throw error;
        }
      }
      stop(409,'conflict');
    }
  };
}
