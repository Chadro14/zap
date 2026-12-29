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
