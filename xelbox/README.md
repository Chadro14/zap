# xelbox sur Vercel

Cette branche conserve l’interface et les intégrations Omega de ZAP V6. Elle utilise une fonction Node.js indépendante, un compte par pseudo et un espace Vercel Blob privé. Aucun autre serveur ou bot ne participe à la connexion.

## Test local

Avec Node 24, exécuter `npm ci`, puis `npm run check`. Lancer `npm run dev` et ouvrir `http://localhost:3186`. Seul le serveur local utilise des comptes temporaires en mémoire. Utiliser des données de test. La commande `npm run check:providers` interroge en direct les métadonnées des fournisseurs.

La compilation copie uniquement les huit fichiers de l’interface dans `public/`. L’API se trouve sous `/api/xelbox`. Les tests et la vérification de syntaxe précèdent la publication.

## Configuration de la préproduction

1. Créer un projet Vercel distinct, à la racine de cette branche. Choisir le préréglage Other et Node.js 24.
2. Relier un stockage Blob **privé** à cet environnement. Vercel injecte `BLOB_READ_WRITE_TOKEN`. Isoler les données de production de celles des tests. Sans stockage, les comptes et toutes les opérations privées sont bloqués.
3. Pour obtenir les résumés en français de TMDB, prévoir si autorisé la variable serveur facultative `TMDB_READ_TOKEN`. Ne jamais recopier sa valeur dans le dépôt ni dans un script client.
4. Tester la création du compte, les recherches, le code TV et la révocation sur deux appareils. Vérifier les quotas, les conditions des fournisseurs et les droits avant toute exploitation commerciale. L’offre Hobby est destinée à l’usage personnel non commercial.
5. Ne basculer le trafic qu’après vérification de la lecture, des droits en RDC et des accès sur les écrans cibles. Le déploiement historique reste indépendant.

## Comptes

Un pseudo comporte 3 à 30 caractères ASCII, un mot de passe 12 à 128 caractères. Il n’y a ni collecte d’adresse e-mail ni réinitialisation par e-mail. Conserver le mot de passe dans un gestionnaire. Le mot de passe est dérivé par scrypt avec sel individuel. Le cookie sécurisé expire au bout de sept jours. Après authentification, un compte peut ouvrir deux sessions. Lorsque la limite est atteinte, le titulaire peut révoquer les autres sessions avec son mot de passe.

Sur la TV, sélectionner « Connexion sur TV par code ». Depuis un téléphone connecté au même site, ouvrir « Mon compte », valider le code de sa propre TV et terminer sur la TV dans les cinq minutes. Le code est lié au navigateur émetteur et ne peut servir qu’une fois.

Les comptes restent enregistrés dans le stockage privé. Les enregistrements temporaires de quotas et de jumelage ont une politique de suppression automatique. Les dates d’expiration et les révocations sont vérifiées côté serveur même avant cette suppression. Les quotas d’écriture et de lecture sont à surveiller dans Vercel.

Les critères d’admission d’un film ou d’un épisode sont décrits dans [SOURCES.md](SOURCES.md).

## 6.4.2 — confort du lecteur téléphone et télécommande
Base 6.4.0 servie en production, conservant strictement le stockage, les routes
API et la liste des sources autorisées. Ajout des touches +/- 10 secondes,
position de lecture, focus vidéo, commandes tactiles et adaptations d'écran.
Aucun fournisseur vidéo externe activé.

## Xelbox 6.5.1

Sur le site officiel, les membres connectés peuvent consulter les fiches Frembed et les langues annoncées par film ou par épisode. Une fiche portant « Fiche uniquement » n’ouvre aucune vidéo. Le serveur vérifie séparément les autorisations de lecture et le lecteur ne reçoit aucun appel vidéo à l’ouverture du catalogue.

La liste des autorisations publiques de lecture externe est vide dans cette version. Voir [les conditions de lecture](./SOURCES.md). Pour désactiver également les fiches, définir `XELBOX_FREMBED=0` sur le projet et recompiler.

### Test local

Cette version conserve les comptes et le lecteur natif de la 6.4.2. Le test local utilise exclusivement des comptes temporaires en mémoire. Aucun secret de production, abonnement Premium ou stockage distant n’est nécessaire.

Avec Node.js 24, exécuter `npm ci --ignore-scripts --no-audit --no-fund`, puis `npm run dev`. Ouvrir [le site local](http://localhost:3186), choisir « Connexion », créer un compte de test et ouvrir « Ajouts Frembed ». Le serveur écoute uniquement sur cette machine. À son arrêt, les comptes locaux disparaissent. Définir `XELBOX_FREMBED=0` avant le lancement pour désactiver ce lecteur.

### Accéder aux versions annoncées

1. Choisir Films, Séries ou Animes. Les animes sont répartis entre séries animées et films d’animation. Ouvrir une fiche puis, si nécessaire, une saison et un épisode. Les versions peuvent changer d’un épisode à l’autre.
2. Pour un autre titre, faire une recherche. Depuis le catalogue xelbox, choisir « Voir les versions Frembed ». Pour les fiches d’anime du catalogue habituel, confirmer le titre, le format et l’année avant de consulter les épisodes. La numérotation peut différer selon les fournisseurs.
3. Choisir « Ouvrir · VF » ou « Ouvrir · VOSTFR » selon les indications du catalogue. Quand le libellé est différent ou manque, « Vérifier dans le lecteur » permet de consulter le menu. Le lecteur externe reçoit les données de connexion du navigateur et peut afficher des publicités.
4. Dans la vidéo, ouvrir « Serveurs » et vérifier la langue. Choisir Uqload dans le groupe VF ou VOSTFR souhaité si le serveur figure dans ce groupe, puis appuyer sur Lecture. La page gratuite de Frembed détermine elle-même les langues et les hébergeurs proposés. Un hébergeur peut être absent ou son fichier indisponible.
5. En cas d’écran noir ou de fichier expiré, ouvrir « Écran noir ? » et essayer une autre source dans la même langue. « Rouvrir le lecteur » retire le cadre, vérifie la session et la sélection puis ouvre un nouveau lecteur. La position de lecture peut être perdue. « Retour » ferme le lecteur.

### Contrôles

- `npm run check` lance les tests hors ligne et la compilation standard. Le contrôle facultatif `node scripts/check-frembed.mjs` interroge le catalogue réel et lit les en-têtes de quatre pages HTML sans demander de flux vidéo.
- Un aperçu Vercel privé exige `VERCEL_ENV=preview` et une activation explicite de `XELBOX_FREMBED=1` à la compilation et à l’exécution, avec stockage de test séparé. La protection de l’aperçu doit être vérifiée indépendamment. Le test local ne demande aucun déploiement.
- En production, la compilation bloque les cadres tiers tant que la liste des autorisations valides est vide. Même si le cadre est disponible, chaque ouverture nécessite une session, le bon titre et des droits en cours de validité dans le pays identifié. Les contrôles locaux utilisent des données fictives.
