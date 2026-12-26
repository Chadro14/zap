# Catalogue de ZAP

## Explorer

Le serveur utilise les routes suivantes de la [passerelle OmegaTech](https://api.omegatech.app/docs) uniquement si Explorer est activé et si la session Sayuri est valide.

| Route | Usage |
| --- | --- |
| `/api/movie/TMDB` | Tendances, recherches et fiches des films et des séries, avec séparation des deux formats après réception |
| `/api/Anime/Anitrenz` | Suggestions issues du classement des animes |
| `/api/Anime/Crunchyroll` | Recherche, saisons, épisodes et statut Premium |
| `/api/movie/archive-detail` | Vérification du nom, de la taille et de l’adresse du fichier d’une édition approuvée dans Sayuri |

Le serveur envoie les titres soumis, le format choisi et les identifiants de catalogue utiles aux requêtes. La saisie seule ne déclenche aucun appel. Les cookies ZAP, les numéros WhatsApp et les codes de connexion ne sont pas transmis. Le navigateur charge les affiches depuis image.tmdb.org. Le [logo TMDB](https://www.themoviedb.org/about/logos-attribution) est servi localement.

Le serveur conserve au plus 45 réponses filtrées en mémoire pendant cinq minutes, regroupe les requêtes identiques et limite les appels simultanés à trois. Une réponse HTTP 429 suspend les nouveaux appels pendant 30 secondes. Les lecteurs tiers et les liens de diffusion renvoyés par la passerelle sont exclus. Les liens vers les sites de TMDB et de Crunchyroll sont construits à partir des identifiants validés.

## Sélection gratuite

Les entrées de `free.json` désignent les vidéos intégrables publiées par leurs chaînes sur YouTube. Les épisodes proviennent de Crunchyroll FR et d’ADN. Les films incluent des publications de Matrics Filmz, Omoni Oboli French Tv, F7 Entertainment et Cinéfilm. Chaque vidéo indique sa chaîne, sa date de publication et les langues annoncées. Pour les séries, l’année indique la première diffusion et les doublages sont regroupés par saison et épisode. Un lecteur multilingue peut exiger de choisir sa piste dans les réglages YouTube.

Vérifier chaque titre et la chaîne avant ajout, puis lancer `node scripts/check-free.mjs` pour vérifier les métadonnées oEmbed. Ce contrôle ne teste pas la lecture ni le territoire. Le lecteur n’est ni téléchargé ni converti par Sayuri. Le chargement de la page demande les images à i.ytimg.com et le lecteur charge uniquement www.youtube-nocookie.com après sélection.

## Collection privée

La sélection historique de 69 titres a été retirée. La collection privée prend ses 293 références dans les éditions intégrées de Sayuri. Les numéros sont communs au site et à WhatsApp. Les 76 animations et les 17 épisodes sont des sélections qui peuvent se recouper.

Les sources vidéo admises sont les éditions publiques de Wikimedia Commons et Internet Archive intégrées dans Sayuri. Les fiches externes de recherche ne sont jamais transformées en liens de lecture. Les crédits, les mentions de licence et le titre d’origine restent accessibles dans le lecteur. La disponibilité et le format dépendent de la source. Les affiches utilisent les vignettes publiques de chaque édition.

Pour ajouter une édition, vérifier les droits de diffusion prévus et le crédit, ajouter la référence à Sayuri puis mettre à jour le test de correspondance des numéros. Les fournisseurs de métadonnées ne donnent pas de droit de diffusion des épisodes.
