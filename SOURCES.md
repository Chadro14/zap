# Catalogue et lecture

Les trois rangées publiques présentent des tendances. Le fichier `trends.json` conserve une sélection de secours en cas de panne. Pour la renouveler manuellement, lancer `npm run trends` et contrôler les changements. Les résultats en ligne peuvent varier selon la date.

| Source | Rôle |
| --- | --- |
| [OmegaTech](https://api.omegatech.app/docs) et TMDB | Recherche paginée de films et séries, fiches, affiches, genres et durées |
| [TMDB](https://developer.themoviedb.org/docs/faq) en accès direct facultatif | Titres et descriptions en français si un accès approprié est configuré |
| MyAnimeList via OmegaTech | Affiches, synopsis et nombre d’épisodes |
| Crunchyroll via OmegaTech | Saisons, titres des épisodes et mention Premium |
| AniTrendz via OmegaTech | Classement des animes |

Le fournisseur peut mêler séries et films dans une même page. xelbox filtre chaque page par type. Le total renvoyé par la passerelle ne donne pas la taille du catalogue. Les résultats des animes sont regroupés par titre pour enrichir la présentation, jamais pour attribuer des droits. Les informations des services tiers ne garantissent ni la langue de l’audio, ni la diffusion, ni la disponibilité en RDC. Les lecteurs intégrés fournis dans les réponses sont ignorés.

## Éditions admissibles

L’inventaire initial de `worker/editions.mjs` est vide. Chaque entrée nécessite une référence exacte de film ou d’épisode, un fichier complet dont la redistribution publique est autorisée, une licence, une preuve documentée, les crédits, la langue, une date limite et un test réel depuis la RDC. Les fichiers privés, les liens temporaires, les fichiers nécessitant un abonnement externe et les droits exclusivement territoriaux ne conviennent pas à ce lecteur direct.

L’audit humain doit contrôler le contenu complet et son audio, la licence et son périmètre, le territoire, la durée de validité et la lecture sur les appareils cibles. Consigner la vérification dans un dossier privé. Ne jamais y substituer une simple requête HTTP. Le manifeste versionné ne contient que des références non confidentielles. Pour chaque lecture, xelbox exige un test de moins de 24 heures et revalide le type MIME, le poids, l’identifiant de version HTTP et la prise en charge des requêtes par plages. Un échec bloque la lecture.

Les essais automatisés utilisent des données fictives et ne contribuent pas au nombre réel de vidéos vérifiées.

## TV & Sport

Sélection éditoriale issue du catalogue public OmegaTech IPTV (action channels, contrôlé le 26 décembre 2026). Les fiches ne sont pas des licences de retransmission. Le répertoire est une liste locale et légère de liens vers les sites officiels des diffuseurs ; aucun manifeste IPTV, lecteur externe ou flux vidéo n’est embarqué. Disponibilité et conditions d’abonnement à vérifier chez chaque diffuseur. Les liens CANAL+ sont ceux de son offre officielle en RDC. Aucun nouveau fournisseur de lecture n’est activé.
