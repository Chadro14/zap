import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const root = fileURLToPath(new URL('../', import.meta.url))
const out = join(root, 'dist/public')
await rm(out, { force: true, recursive: true })
await mkdir(out, { recursive: true })
// Liste fermée. Aucun fichier de configuration, journal, secret ou média.
for (const file of ['index.html', 'style.css', 'zap.js', 'lecteur.js', 'catalogue.js']) {
  await copyFile(join(root, file), join(out, file))
}
await writeFile(join(out, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: DENY
  Cache-Control: public, max-age=0, must-revalidate
`)
