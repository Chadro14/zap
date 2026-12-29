import {build} from './build.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createXelbox} from '../worker/index.mjs';
import {createFrembed} from '../worker/frembed.mjs';
import {memory} from '../test/memory.mjs';
import config from '../vercel.json' with {type:'json'};

await build({local:true});
const handle=createXelbox({store:memory(),local:true,
  frembed:process.env.XELBOX_FREMBED==='0'?undefined:createFrembed()});
const port=Number(process.env.PORT||3186),base='http://localhost:'+port;
const mime={html:'text/html',svg:'image/svg+xml',css:'text/css',js:'text/javascript'};
createServer(async(req,res)=>{
  try{
    if(req.headers.host!=='localhost:'+port){res.writeHead(421).end();return}
    const url=new URL(req.url,base);
    if(url.origin!==base){res.writeHead(400).end();return}
    for(const h of config.headers[0].headers)res.setHeader(h.key,h.value);
    if(url.pathname==='/api/xelbox'){
      const result=await handle(new Request(url,{headers:req.headers,method:req.method,
        ...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})}));
      for(const [key,value] of result.headers)if(key!=='set-cookie')res.setHeader(key,value);
      if(result.headers.has('set-cookie'))res.setHeader('set-cookie',result.headers.getSetCookie());
      res.writeHead(result.status).end(await result.text());return;
    }
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!/^[a-z]+\.(html|svg|css|js)$/.test(file))throw Error();
    const data=await readFile(new URL('../public/'+file,import.meta.url));
    res.writeHead(200,{'content-type':mime[file.split('.')[1]]+'; charset=utf-8'}).end(data);
  }catch{res.writeHead(404).end()}
}).listen(port,'127.0.0.1',()=>console.log(base+' · comptes temporaires de test'));
