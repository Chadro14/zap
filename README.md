# [Xelbox 6.5.1](./xelbox/)

Le dossier [xelbox](./xelbox/) contient le code du [site officiel](https://zap-rdc.vercel.app/) et les [instructions de test local](./xelbox/README.md). Vercel publie le projet depuis `zap-vercel-autonome`. Le catalogue Frembed est accessible aux membres connectés. La lecture externe, avec choix du serveur dans le lecteur, dépend des [autorisations par titre et par territoire](./xelbox/SOURCES.md).

Les fichiers à la racine conservent l’ancienne application ZAP pour Cloudflare et Sayuri.

---

# ZAP V6 · Omega

[Adresse Cloudflare de ZAP](https://zap-rdc.altessemwamboko.workers.dev/) · [Serveur Sayuri](https://zap-rdc.apps.bot-hosting.cloud/)

L’accueil présente les films, séries et animes d’OmegaTech. Les anciennes sélections vidéo ont été retirées. Les classements publics contiennent des métadonnées et des affiches. Un titre proposé dans le catalogue ne garantit aucune disponibilité en streaming.

## Accès privé

Sur WhatsApp, le titulaire du compte jumelé à Sayuri écrit `.netflix 5` dans « Message à vous-même » et ouvre le lien privé valable dix minutes. Pour une TV ou un autre navigateur, choisir « Accès Sayuri », afficher le code puis envoyer `.zap` et les huit chiffres dans la même conversation. La commande `.zap reset` révoque les appareils. Deux écrans sont autorisés. Les cookies sont propres à chaque domaine.

La recherche, les fiches détaillées et le lecteur restent liés à la session. Le bouton « Lire dans ZAP » apparaît uniquement si Omega confirme une édition MP4 approuvée. Les épisodes Premium restent indiqués comme tels.

## Mise en ligne

Avec Node 24, exécuter `npm test` et `npm run build`. Le script `node scripts/refresh-trends.mjs` actualise le dernier classement de secours avant compilation. Le test `node scripts/check-omega.mjs ../SAYURI-v2` utilise les vraies routes du fournisseur sans télécharger de vidéo.

Installer uniquement le dossier produit `dist/zap` à côté de `bot-connect.mjs` sur le serveur Sayuri. Préserver les sessions et la configuration locales. Conserver une sauvegarde de la version précédente, relancer le processus Sayuri et vérifier `/api/health` et les trois catégories de `/api/trends`. Publier ensuite `cloudflare/worker.js` dans le Worker `zap-rdc` via le compte Cloudflare propriétaire. Le Worker dessert l’interface à la même adresse sans héberger de copies de vidéos. Il ne transmet au serveur ZAP que les requêtes prévues pour ce service.

Voir [SOURCES.md](SOURCES.md) pour le détail des données échangées.
