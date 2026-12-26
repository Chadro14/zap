# Sources de ZAP

La [passerelle OmegaTech](https://api.omegatech.app/docs) fournit les fiches de ZAP. Le serveur utilise quatre routes.

| Route OmegaTech | Usage |
| --- | --- |
| `/api/movie/TMDB` | Tendances, films et séries |
| `/api/Anime/Anitrenz` | Classement des animes |
| `/api/Anime/Crunchyroll` | Saisons, épisodes et statut Premium |
| `/api/movie/archive-detail` | Contrôle du fichier MP4 avec le catalogue de référence de Sayuri |

Les pages publiques proposent trois classements fixes. Les classements sont gardés en mémoire cinq minutes. Une version de secours, limitée aux titres et métadonnées, assure l’affichage en cas de panne. Les affiches proviennent de TMDB et des serveurs d’images utilisés par AniTrendz. Les données de recherche sont envoyées uniquement après validation dans l’espace connecté. Aucun cookie, numéro WhatsApp ou code d’accès n’est envoyé à OmegaTech.

ZAP ne reprend pas les lecteurs tiers fournis dans les réponses. La sélection de Sayuri ne figure plus dans l’interface. Elle reste un registre de vérification des éditions d’archive. La lecture requiert la confirmation d’OmegaTech et la validation de la source par Sayuri. Les fichiers compatibles proviennent d’Internet Archive.

Les crédits et le logo TMDB figurent au bas de l’interface. Les [conditions de TMDB](https://developer.themoviedb.org/docs/faq) distinguent l’usage commercial. Les conditions et droits de chaque source restent à vérifier pour l’utilisation envisagée.
