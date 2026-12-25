// Sizes returned by Commons imageinfo for Sayuri's original 293 editions.
const small = new Set([38,91,98,101,189,192,193,194,203,205,206,209,210,222,246,259,265,266,277,278]);
const medium = new Set([20,21,33,46,47,48,49,50,51,52,53,54,64,69,70,74,75,76,79,89,97,197,211,216,217,223,228,241,243,244,247,249,254,258,260,264,272,274,275,279,280,281,286,288,289]);
function poster(id,e) {
  const path = e.sources?.[0] || e.url?.split('/commons/')[1];
  if (path) {
    const [a,b,name] = path.replace(/^transcoded\//,'').split('/');
    const size = small.has(+id) ? 250 : medium.has(+id) ? 330 : 500;
    return 'https://thumb.wikimedia.org/wikipedia/commons/thumb/'+a+'/'+b+'/'+name+'/'+size+'px-'+name+'.jpg';
  }
  const archiveId = e.archive?.id || new URL(e.url).pathname.split('/')[2];
  return 'https://archive.org/services/img/'+encodeURIComponent(archiveId);
}
export function listing(rows) {
  return rows.map(({id,code,title,animation,episode,japan,entry:e})=>({
    id,code,title,animation,episode,japan,poster:poster(id,e),seconds:e.seconds || 0,
    aliases:e.aliases || [],credit:e.credit,subtitle:e.episodeTitle || '',
  }));
}
export function allowed(input) {
  try {
    const u = new URL(input);
    return u.protocol==='https:' && !u.username && !u.password && !u.port && !u.hash &&
      ((u.hostname==='upload.wikimedia.org' && u.pathname.startsWith('/wikipedia/commons/')) ||
       (u.hostname==='archive.org' && u.pathname.startsWith('/download/')));
  } catch {return false}
}
