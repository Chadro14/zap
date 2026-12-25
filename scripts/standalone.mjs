import {readFile} from 'node:fs/promises';
console.log(await readFile(new URL('../cloudflare/worker.js',import.meta.url),'utf8'));
