// Contrôle facultatif des trois services, sans requête de fichier multimédia.
import {inspect} from '../worker/providers.mjs'
import '../catalogue.js'

const jobs = globalThis.zapCatalogue.flatMap(work=>work.parts.flatMap((part,i)=>
  part.sources.map(source=>({id:work.id,number:i+1,source}))))
const stats = {}
let problems = 0
async function run(){
  while(jobs.length){
    const {id,number,source} = jobs.shift()
    let status
    try { status=(await inspect(source,process.env.YOUTUBE_API_KEY)).status }
    catch { status='unknown' }
    const k = source.provider+' / '+status
    stats[k]=(stats[k]||0)+1
    if(status!=='metadata'){
      console.log(id,number,source.provider,status)
      problems++
    }
  }
}
await Promise.all(Array.from({length:3},run))
console.table(stats)
if(problems)process.exitCode=2
