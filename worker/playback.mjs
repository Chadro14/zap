// Le Worker ne connaît aucune URL vidéo externe : seul un service de confiance
// configuré par l'opérateur peut fournir un média déjà autorisé en RDC.
const PLAYBACK_TYPES = new Set(['video/mp4','video/webm']);
const PLAYBACK_PROOF_LIMIT = 4096;

export async function resolvePlayback(env, item) {
  if (item.rightsStatus !== 'authorized' || typeof env?.ZAP_PLAYBACK?.fetch !== 'function') return null;
  try {
    const response = await env.ZAP_PLAYBACK.fetch(new Request('https://zap-playback.internal/resolve/' + item.id, {
      method:'GET', headers:{Accept:'application/json'}, redirect:'error'
    }));
    if (!response.ok || response.redirected || !/^application\/json\b/i.test(response.headers.get('Content-Type')||'') ||
        Number(response.headers.get('Content-Length')||0)>PLAYBACK_PROOF_LIMIT || !response.body) return null;
    const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
    let bytes=0, raw='';
    try {
      while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>PLAYBACK_PROOF_LIMIT)return null;raw+=decoder.decode(value,{stream:true});}
      raw+=decoder.decode();
    } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
    const proof=JSON.parse(raw);
    if(proof?.id!==item.id||proof.rightsStatus!=='authorized'||proof.territory!=='CD'||proof.available!==true||
       !PLAYBACK_TYPES.has(proof.contentType)||typeof proof.rightsEvidence!=='string'||
       !proof.rightsEvidence.trim()||proof.rightsEvidence.length>1000) return null;
    return {contentType:proof.contentType};
  } catch { return null; }
}

export async function servePlayback(req, env, item, proof) {
  if(!proof||typeof env?.ZAP_PLAYBACK?.fetch!=='function')return new Response(null,{status:503});
  const range=req.headers.get('Range');
  if(range && !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range))return new Response(null,{status:416,headers:{'Cache-Control':'no-store'}});
  try {
    const headers={Accept:proof.contentType};
    if(range)headers.Range=range;
    const response=await env.ZAP_PLAYBACK.fetch(new Request('https://zap-playback.internal/media/'+item.id,{method:req.method,headers,redirect:'error'}));
    if(response.redirected||![200,206,416].includes(response.status))return new Response(null,{status:503});
    const output={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'};
    const contentRange=response.headers.get('Content-Range');
    if(response.status===416){
      if(contentRange&&/^bytes \*\/\d+$/.test(contentRange))output['Content-Range']=contentRange;
      return new Response(null,{status:416,headers:output});
    }
    if((response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!==proof.contentType)return new Response(null,{status:503});
    if(response.status===206){
      if(!contentRange||!/^bytes \d+-\d+\/(?:\d+|\*)$/.test(contentRange))return new Response(null,{status:503});
      output['Content-Range']=contentRange;
    }
    output['Content-Type']=proof.contentType;
    if(response.headers.get('Accept-Ranges')==='bytes')output['Accept-Ranges']='bytes';
    const length=response.headers.get('Content-Length');
    if(length&&/^\d+$/.test(length))output['Content-Length']=length;
    return new Response(req.method==='HEAD'?null:response.body,{status:response.status,headers:output});
  } catch { return new Response(null,{status:503}); }
}
