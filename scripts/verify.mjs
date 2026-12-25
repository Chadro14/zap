// Contrôle hors ligne des métadonnées synchronisées. Aucun média n'est consulté.
import { readFile } from 'node:fs/promises';
import { normalizeManifest } from '../worker/manifest.mjs';
const manifest=normalizeManifest(JSON.parse(await readFile(new URL('../catalogue-manifest.json',import.meta.url),'utf8')));
const counts=Object.fromEntries(['film','serie','anime'].map(kind=>[kind,manifest.items.filter(item=>item.kind===kind).length]));
console.log(JSON.stringify({version:manifest.version,references:manifest.items.length,parType:counts,droitsDeclarés:manifest.items.filter(item=>item.rightsStatus==='authorized').length,lectureVérifiée:0},null,2));
