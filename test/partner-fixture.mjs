// Artificial route and field names used only with the local fetch stub.
// These are NOT partner documentation. Never upload this as a live profile.
export const sample={
  apiOrigin:'https://heiwastream.fr',frameOrigin:'https://heiwastream.fr',
  header:'X-Api-Key',prefix:'',
  type:{film:'movie',anime:'animation'},
  catalogue:{path:'/__fixture__/listing',query:{format:'{type}',language:'{lang}',page:'{page}',term:'{q}'},
    fields:{items:'data.rows',type:'kind',id:'ref',title:'name',year:'year',languages:'voices',poster:'cover',pages:'data.pages'}},
  episodes:{path:'/__fixture__/entries/{id}',fields:{items:'list',season:'s',episode:'e',languages:'voices'}},
  player:{path:'/__fixture__/viewer/{id}',query:{s:'{season}',e:'{episode}',audio:'{lang}',format:'{type}'},fields:{url:'embed'}}
};
export const fakeKey='injected-for-unit-testing-only';
export function fakePartner(url,options){
  if(options.headers[sample.header]!==fakeKey||options.redirect!=='error')throw Error('unexpected headers');
  if(url.origin!==sample.apiOrigin||!url.pathname.startsWith('/__fixture__/'))throw Error('unexpected origin');
  const p=url.searchParams;
  if(url.pathname.endsWith('/listing')){
    const rows=[
      {kind:'animation',ref:'a22',name:'Blue Lock',year:2022,voices:['VF','VOSTFR']},
      {kind:'movie',ref:'m33',name:'Film témoin',year:2026,voices:['VF']},
      {kind:'misc',ref:'x',name:'Autre',voices:['VF']},
      {kind:'animation',ref:'de',name:'Sans français',voices:['DE']},
      {kind:'animation',ref:'a22',name:'Doublon',voices:'VF'},
    ];
    if(p.get('page')==='2')rows.splice(0,rows.length,{kind:'movie',ref:'m44',name:'Autre film',voices:'VOSTFR'});
    const result=rows.filter(r=>!p.has('term')||r.name.toLowerCase().includes(p.get('term').toLowerCase()));
    return Response.json({ignored:fakeKey,data:{rows:result,pages:2}});
  }
  if(url.pathname.endsWith('/entries/a22'))return Response.json({list:[
    {s:2,e:3,voices:'VOSTFR'},{s:1,e:1,voices:'VF'},{s:1,e:1,voices:'VOSTFR'},{s:1,e:2,voices:'DE'}
  ]});
  if(url.pathname.includes('/viewer/'))return Response.json({embed:sample.frameOrigin+url.pathname+url.search});
  return Response.json({},{status:404});
}
