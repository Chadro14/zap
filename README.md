# ZAP V5 avec Sayuri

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
