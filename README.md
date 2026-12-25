# ZAP V6 avec Sayuri

Cette branche prépare l’intégration de HeiwaStream. Le test local utilise des réponses simulées. Le profil partenaire réel, les autorisations pour le domaine et la lecture de Blue Lock n’ont pas encore été vérifiés. La V5 reste en production.

## Catalogue partenaire

Les nouveaux contrôles se trouvent dans la collection Sayuri après connexion. La recherche interroge le serveur par pages. Le serveur ne transmet que les champs nécessaires aux fiches et l’adresse validée du lecteur intégré. Il ne télécharge aucune vidéo. Sans configuration, le bouton HeiwaStream disparaît et aucun appel partenaire n’est envoyé.

### Configuration privée

Récupérer la configuration auprès du [portail partenaire](https://heiwastream.fr/api) pour le domaine de ZAP. Vérifier les conditions du lecteur, l’offre, le territoire et la diffusion sur un service avec abonnement avant activation. Les chemins et champs du fichier de simulation ne correspondent à aucune documentation validée.

1. Utiliser la variable serveur `HEIWASTREAM_API_KEY` ou un fichier privé `heiwastream.key` à côté de la base de sessions de Sayuri, dans `.zap-data/`. Garder ces données hors de Git et de `dist/zap`.
2. Créer dans ce même répertoire un fichier `heiwastream.json` conforme aux exemples officiels. Conserver ce répertoire et ses fichiers accessibles uniquement au compte du service.
3. Tester le profil dans un répertoire de préparation avant son installation avec `node scripts/check-heiwa.mjs /chemin/du/repertoire`. Le script ne donne aucun lien signé. Il vérifie la liste des films et les lecteurs du premier épisode de Blue Lock annoncés en VF et VOSTFR.
4. Vérifier dans un navigateur sur le domaine autorisé qu’une session active donne accès au lecteur, que l’image et le son démarrent et que le changement d’épisode fonctionne. Un chargement de cadre seul ne valide pas la lecture.

### Format interne du profil

Le module accepte des requêtes HTTPS GET avec réponse JSON. Si le fournisseur utilise un autre contrat, adapter le module avant activation.

- `apiOrigin` et `frameOrigin` sont les origines HTTPS exactes des interfaces officielles, sans chemin. Le module vérifie que ces origines sont sous heiwastream.fr. Il refuse les redirections du serveur.
- `header` et `prefix` indiquent l’en-tête d’authentification et son éventuel préfixe. La clé est lue séparément du profil.
- Les dictionnaires `type` et `language` permettent de traduire les valeurs internes `film`, `anime`, `VF` et `VOSTFR`.
- Chaque opération indique un `path` relatif à l’origine, une table `query` de paramètres et une table `fields` de chemins pointés vers les champs de réponse. Les marqueurs disponibles sont `{q}`, `{page}`, `{type}`, `{id}`, `{lang}`, `{season}` et `{episode}`, suivant l’opération. La recherche libre est acceptée uniquement dans la table de paramètres.
- `catalogue` et éventuellement `search` attendent une liste `items` et un nombre de pages `pages` ou un booléen `next`. Chaque fiche fournit `id`, `title`, `type`, `languages` et éventuellement `year` et `poster`. Un maximum de 120 fiches par page est accepté.
- `episodes` attend une liste `items` avec `season`, `episode` et `languages`. Le lecteur est demandé à la sélection de l’utilisateur. L’opération `player` attend un champ `url` qui pointe vers un cadre autorisé. Les fichiers vidéo et listes de lecture bruts sont refusés.

Pour la recette hors ligne, `npm test` utilise des données inventées exclusivement dans `test/`. La compilation `npm run build` exclut les simulations, le profil et les secrets.

## Version en ligne


[Ouvrir ZAP](https://zap-rdc.apps.bot-hosting.cloud/)

## Sélection gratuite

[Blue Lock](https://zap-rdc.apps.bot-hosting.cloud/?titre=blue-lock) · [Animes](https://zap-rdc.apps.bot-hosting.cloud/?vue=anime) · [Films](https://zap-rdc.apps.bot-hosting.cloud/?vue=films)

La sélection gratuite est accessible dès l’accueil. Un clic charge un lecteur YouTube en mode de confidentialité avancé. L’utilisateur démarre la vidéo. Aucune copie des vidéos n’est servie par ZAP. Les chaînes peuvent restreindre la lecture selon le territoire ou l’appareil.

## Collection privée de Sayuri

Choisis « Accès Sayuri » pour afficher ton code ou « Ma collection » si tu as déjà une session.

Dans WhatsApp, le titulaire du numéro relié à Sayuri envoie `.netflix` dans sa conversation personnelle. Le choix 5 renvoie un lien individuel valable dix minutes. Le choix 6 explique la connexion sur TV et PC. Affiche le code sur le second appareil puis envoie `.zap` suivi des huit chiffres dans la même discussion. Ne valide que ton propre écran. Utilise `.zap reset` pour déconnecter tous les écrans.

## Exploitation

ZAP est servi par le processus de Sayuri avec Node 24. Lance `npm test` et `npm run build` ici puis copie le dossier `dist/zap` dans le dossier de Sayuri V4. Pour contrôler les correspondances, lance `node scripts/verify.mjs ../SAYURI-v2` en indiquant le chemin de Sayuri. La configuration locale et le démarrage sont décrits dans le README de Sayuri. Wrangler publie uniquement la redirection depuis l’ancienne adresse Cloudflare.

Le serveur appelle le catalogue de Sayuri à la demande. Les réponses privées ne sont pas mises en cache. Les deux sessions par abonnement sont liées à l’autorisation Bot Connect, avec une durée maximale de sept jours. Les liens et codes sont à usage unique. Les liens expirent aussi à la génération du suivant. Une perte de synchronisation prolongée suspend l’accès.

Pour les 293 titres de la collection privée, les vidéos restent chez leurs hébergeurs publics. Les appareils doivent lire les formats originaux, notamment WebM ou MP4. Si la lecture est impossible, utilise le numéro indiqué avec `.mp4` sur WhatsApp pour demander la conversion. Les contrôles ZAP protègent le service et ne rendent pas privées les copies disponibles à la source.
