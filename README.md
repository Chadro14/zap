# ZAP × SAYURI — branche de revue

Reprise du dépôt ZAP existant (interface, styles, architecture Cloudflare et tests). Cette version de revue remplace l'ancien catalogue **dans l'application**, sans effacer le fichier historique `catalogue.js`, les anciens essais de lecteur ni l'historique Git.

## Catalogue

Le fichier `catalogue-manifest.json` est une copie de métadonnées issue de SAYURI-v2 au commit [10c7b3bb](https://github.com/Chadro14/SAYURI-v2/commit/10c7b3bbda251a981c63bfe454867264b7f71d95) (manifest v1) : **293 numéros conservés**, 207 films, 17 références de séries, 69 animés. Aucun lien vidéo ni clé dans cette copie. Les 293 droits sont actuellement non vérifiés : aucune source vidéo n'est publiée. Les affiches absentes utilisent une vignette de référence locale.

L'application affiche, filtre et cherche les numéros exacts de SAYURI. Elle n'utilise jamais l'ancien catalogue comme secours. Pour actualiser la copie hors ligne depuis un nouvel export Sayuri déjà obtenu localement :

```sh
npm run sync-manifest -- /chemin/vers/catalogue-manifest.json
npm test
npm run standalone
```

La mise à jour refuse les duplications de numéro et la disparition accidentelle d'une référence existante. Le Worker accepte aussi une source de métadonnées distante **facultative** via `SAYURI_MANIFEST_URL` (HTTPS, sans paramètres) et le secret distinct `SAYURI_MANIFEST_TOKEN` (32 caractères minimum). Il interroge ce seul service avec un bearer côté serveur, refuse les redirections, applique un délai maximal et met en cache les métadonnées nettoyées pendant 60 secondes. En cas d'échec, il garde la copie de métadonnées et retire les déclarations de droits devenues incertaines. Aucun point d'accès distant n'est actuellement confirmé dans l'installation Sayuri.

## Accès TV/PC

Le module `worker/auth.mjs` utilise un Durable Object SQLite `ZapAuth` et le binding `ZAP_AUTH`. La migration est inscrite dans `wrangler.jsonc`. Un secret serveur distinct `ZAP_SAYURI_SECRET` (au moins 32 octets) est indispensable ; jamais dans un fichier Git, dans le navigateur ou dans le catalogue.

Le navigateur demande un code via `POST /api/auth/request`, affiche `.zap CODE`, conserve le jeton à usage unique en mémoire et attend la confirmation WhatsApp. Le bot de confiance confirme uniquement depuis son serveur, avec `POST /api/auth/confirm`, le corps exact `{"code":"...","accountId":"..."}`, les en-têtes `X-Zap-Timestamp`, `X-Zap-Nonce`, `X-Zap-Signature` et la signature HMAC-SHA256 du texte `timestamp\nnonce\nPOST\n/api/auth/confirm\ncorps-brut`. L'identifiant du compte doit être un pseudonyme stable, pas un téléphone brut. La fenêtre de signature est courte, les confirmations et jetons ne sont pas rejouables. La validation dure dix minutes, les cookies d'appareil/session sont Secure, HttpOnly, SameSite Strict et le maximum est de deux appareils par compte. Sans binding durable et secret, les routes d'authentification refusent l'accès.

Ce protocole est testé en SQLite localement. Le raccordement du vrai bot SAYURI et la remise d'un code WhatsApp ne sont pas confirmés en production. L'accès à une vidéo exige également des droits vérifiés et une source autorisée réelle. Le binding facultatif `ZAP_PLAYBACK` désigne exclusivement un service de confiance indépendant qui fournit une preuve de droits pour la RDC et un flux déjà autorisé. Le Worker n'accepte aucune URL vidéo du catalogue ni requête externe arbitraire. Il exige un appareil validé et une preuve de droits à chaque requête de métadonnées de lecture ou de plage du média. Sans binding, ou sans preuve explicite, aucune vidéo n'est transmise. Les tests avec octets synthétiques illustrent ce contrat ; la source de production n'est pas configurée.

## Tests et déploiement

```sh
npm ci
npm run standalone
npm test
npm run verify
npm run build
npm run check
```

Les anciens tests de lecteur ne consultent aucun média : ils simulent des événements. Le nouveau site ne charge pas l'ancien lecteur ou catalogue. Les tests de catalogue, d'accès SQLite et de navigation directionnelle utilisent des réponses simulées et du contenu de test. La compatibilité effective VIDAA/TV doit être confirmée sur la télévision ; navigation directionnelle et retour sont préparés sans API spécifique constructeur.

Le Worker `zap-rdc` peut être déployé avec Wrangler uniquement après vérification du compte Cloudflare, du binding SQLite, des deux secrets distincts et du service de confirmation Sayuri. Le fichier autonome est régénéré depuis les sources ; importer manuellement le script ne configure pas automatiquement les bindings, la migration ou les secrets. Aucun nouveau service payant ni déploiement de production n'est entrepris par cette branche.

L'ancienne adresse réservée `zap-rdc.apps.bot-hosting.cloud` n'est **pas** une preuve que ZAP répond. L'adresse finale, la lecture autorisée depuis la RDC et le parcours sur VIDAA restent à vérifier après configuration.
