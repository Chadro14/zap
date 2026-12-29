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

## Catalogue Frembed et lecteur externe

L’adaptateur interroge les listes de films, de séries et d’animes et les fiches par identifiant TMDB. Il traite seulement les données utiles et ne suit aucune redirection. Le serveur vérifie la session xelbox avant et après l’appel. Les limites sont de 12 entrées par page sur 100 pages, trois requêtes simultanées par instance, un mégaoctet par réponse et huit secondes par appel. Les caches locaux des pages et des fiches expirent après cinq et deux minutes respectivement.

Le lecteur externe est distinct de la bibliothèque d’éditions MP4. Toute ouverture passe par une vérification du type, de l’identifiant, de la saison et de l’épisode. Le serveur reconstruit le chemin attendu et refuse les correspondances inexactes. Seul le domaine configuré est autorisé. Les liens libres, les changements automatiques de domaine et les URL de flux ne sont pas acceptés. Aucune fiche Frembed ne crée de licence ou d’édition vérifiée dans la bibliothèque de xelbox.

Les indications de langue proviennent du catalogue. Une indication absente reste inconnue. Le cadre externe est créé au clic et retiré à la fermeture. Les fenêtres publicitaires supplémentaires et la navigation forcée de la page principale ne sont pas autorisées par le cadre. Selon le navigateur et le fournisseur, certaines vidéos peuvent rester indisponibles.

L’écran de lecture garde une aide accessible même quand le navigateur signale le chargement d’une page vide. En cas de chargement lent, cette aide apparaît après vingt secondes sans interrompre une lecture qui aurait déjà commencé. Le site ne peut pas observer le décodage dans le lecteur d’un autre domaine. Aucune sélection de serveur ni navigation vers un hébergeur ne se fait automatiquement depuis xelbox.

### Langues et animes en 6.5

Le catalogue d’animes sépare les films des séries. Une fiche récapitulative ne suffit pas à identifier un épisode ou sa langue. L’adaptateur redemande le détail et regroupe les versions par identifiant TMDB, format, saison et épisode. Il ignore les langues des liens qui ne correspondent pas. Les identifiants Crunchyroll et MyAnimeList restent distincts des identifiants TMDB.

Une demande explicite de VF ou VOSTFR doit correspondre aux données de la fiche. Une mention « Multi » ou « VO » seule ne suffit pas à activer les deux choix. Le catalogue et le menu du lecteur peuvent diverger. Le choix de langue guide l’utilisateur et le menu du lecteur lui permet de sélectionner lui-même Uqload si une source est réellement proposée dans cette langue. Xelbox ne récupère ni ne relaie le flux.

### Lecture externe sur le site officiel

La version 6.5.1 ouvre le catalogue aux comptes connectés. Le serveur sépare les langues signalées par le fournisseur et la possibilité de démarrer la lecture. Lorsqu’aucune fiche n’est autorisée, les métadonnées restent disponibles et les cadres externes restent bloqués.

Le registre `approvals` dans `worker/frembed-public.mjs` est indépendant de la bibliothèque MP4. Pour chaque accord vérifié, utiliser une référence publique non confidentielle (`reference`), le format TMDB (`kind` vaut `movie` ou `tv`), l’identifiant TMDB en texte (`id`), les pays couverts (`countries`, codes à deux lettres) et l’échéance exclusive en millisecondes UTC (`expires`). Les contrats restent hors du dépôt. La valeur `completePlayer` indique que l’accord couvre toutes les versions et sources accessibles via le lecteur pour le titre, y compris les épisodes pour une série. Le menu externe permet d’en changer et ne permet pas de limiter l’accès à un seul doublage.

Seul le serveur valide l’accès, avec le pays fourni par Vercel. Il refait le contrôle après la réponse du fournisseur, sans mémoriser une décision pour un autre utilisateur. Une autorisation manquante, expirée ou incomplète laisse la fiche consultable. Chaque mise à jour du registre demande une compilation. Le bouton de lecture et l’aide Uqload n’apparaissent que si le titre passe ces contrôles et qu’un lecteur correspond à la fiche.
