# Zap · Bilan des sources pour la RDC

**Contrôle du 19 décembre 2026.** Aucun fournisseur examiné ne donne à la fois un vaste catalogue de films, séries et animés en français, une lecture intégrée vérifiée en République démocratique du Congo, un droit commercial général et un encaissement confirmé en RDC, le tout sans frais initiaux.

## Essayer Zap

Le Worker Cloudflare `zap-rdc` sert l’interface et l’API sur le même domaine. Le catalogue est une sélection de 43 titres et 78 liens. Pour le mettre à jour, modifier `catalogue.js`, lancer les tests puis redéployer. Le mode local de secours utilise cette même sélection si l’API ne répond pas.

Avec Node 22.19 ou ultérieur, lancer `npm ci` puis `npm run dev` pour tester l’interface sur HTTP. La commande `npm run check` exécute les tests hors ligne et simule le déploiement. La commande facultative `npm run verify` interroge les services de métadonnées en ligne. Son code de sortie est 2 si une source reste à vérifier.

Pour une première publication, vérifier le compte Cloudflare cible et la disponibilité du nom, puis exécuter `npm run deploy` avec Wrangler authentifié. La compilation prépare uniquement les quatre fichiers publics et les en-têtes. Vérifier ensuite `/api/health`, `/api/stats`, `/api/catalogue` et `/api/titres/ada/parties/1` sur l’adresse publiée.

Pour un déploiement manuel sans autoriser l’accès à GitHub, lancer `npm run standalone` puis copier tout le fichier généré `cloudflare/worker.js` dans l’éditeur du Worker Cloudflare. Il intègre les ressources de l’interface et fonctionne sans liaison ASSETS. Répéter cette étape après chaque modification si ce mode est utilisé. Le déploiement Wrangler reste possible sous le même nom.

- `GET /api/catalogue` accepte les filtres `q`, `format`, `source` et `audio=fr`. Le dernier filtre sélectionne les titres pour lesquels un extrait français a été relevé pour chaque partie.
- `GET /api/titres/{id}` renvoie une fiche. Ajouter `/parties/{numero}` à partir de 1 pour vérifier les lecteurs de cette partie. Le serveur consulte uniquement les API JSON des sources du catalogue, sans suivre les redirections.
- YouTube utilise oEmbed par défaut. Le secret facultatif `YOUTUBE_API_KEY`, à définir dans Cloudflare uniquement, active le contrôle des restrictions déclarées pour le pays CD via YouTube Data API. Les autres contrôles utilisent PeerTube et Wikimedia Commons. Le statut `metadata` indique qu’une fiche compatible a été obtenue. Il ne garantit ni la lecture depuis la RDC ni les droits de diffusion.
- Seuls les résultats de contrôle et leur date sont mis en cache par le Worker, pendant six heures en cas de succès, quinze minutes si une vérification est nécessaire et une minute en cas d’incertitude technique. Les vidéos sont lues directement chez les fournisseurs. Zap ne télécharge, ne relaie et ne conserve aucune vidéo sur le serveur.

Ouvrir la loupe pour consulter les 43 fiches. Sélectionner le filtre **4 nouveautés** ou **Français entendu**. Le bouton **RDC** affiche les résultats déclarés et permet de les exporter. Les essais sont enregistrés dans le navigateur par adresse de lecteur. Il faut essayer chaque partie d’un programme avant qu’il soit marqué comme testé. Les essais ne vérifient pas automatiquement le pays de la connexion.

Les images viennent des sites éditeurs et des hébergeurs. Les lecteurs sont chargés à l’ouverture des fiches. Chaque fournisseur peut recevoir les informations techniques de connexion du navigateur. Aucun fichier vidéo n’est stocké dans ce dépôt et les flux ne transitent pas par Zap. Aucune publicité n’est active.

## Catalogue d’essai

| Format | Fiches | Français entendu sur un extrait de chaque partie |
|---|---:|---:|
| Longs métrages, y compris documentaires | 33 | 10, dont un multilingue |
| Films d’animation japonais | 4 | 0 |
| Court métrage d’animation | 1 | 1 |
| Séries annoncées intégrales | 2 | 1 |
| Premières saisons d’animé | 2 | 0 |
| Épisode d’animation isolé | 1 | 1 |
| **Total** | **43** | **13** |

Le total inclut 39 fiches de la sélection précédente et 4 nouvelles œuvres. Les 78 liens de lecteurs correspondent à des parties et des versions alternatives. Les neuf épisodes de [Share Alike](https://sharealike.dailleurs.net/les-episodes/) ont été écoutés séparément. [Noob](https://www.youtube.com/watch?v=rPC5dMVmqtw) couvre le cycle 2008–2024. [L’Attaque des Titans](https://www.youtube.com/watch?v=y9AA2fzUUgc) et [Les Mystérieuses Cités d’or](https://www.youtube.com/watch?v=vpF8cw9CnXw) restent limités à leurs premières saisons. Pepper & Carrot est limité à l’épisode 3. Les films Olive et Tom 2 à 4 restent en français probable.

Les 30 fiches YouTube sont des candidats. Le lecteur avait affiché une durée lors des essais, sans progression de lecture. Les droits territoriaux peuvent évoluer. Les autres liens se limitent aux programmes dont un extrait a démarré. Une écoute ponctuelle ne confirme ni la langue pendant toute la durée ni l’intégrité de l’œuvre. Aucun test ne certifie la lecture depuis un réseau congolais. Tous les droits de commercialisation restent à contrôler.

### Quatre nouveaux longs métrages

| Œuvre et source | Durée | Écoute | Avant exploitation |
|---|---:|---|---|
| [La bataille de la Plaine](https://horscine.org/film/la-bataille-de-la-plaine/) | 1 h 15 min 54 | Français à 17 min 45 | CC BY-ND affichée. Conserver l’œuvre intacte et vérifier la version de licence. |
| [Bouh !](https://www.le-tamis.info/video/bouh-un-film-sur-le-squat-des-400-couverts) | 1 h 37 min 12 | Français à 4 min 05 et 7 min 42 sur deux hébergeurs | CC BY-SA affichée par les deux instances. Vérifier l’autorité des déposants auprès du collectif. |
| [Le père Noël contre les Martiens](https://horscine.org/film/le-pere-noel-contre-les-martiens/) | 1 h 20 min 46 | Français à 7 min 42 | La fiche indique le domaine public. Vérifier les droits territoriaux et le doublage séparément. |
| [Quelque chose à dire](https://www.ireams.eu/index.php/fr/production/documentaire-quelque-chose-dire) | 1 h 12 min 49 | Français à 4 min 05 | Le producteur signale plusieurs langues. CC BY-SA affichée sur PeerTube. Ne pas présenter le film comme intégralement doublé. |

Les quatre nouveautés utilisent les lecteurs PeerTube des diffuseurs. Les deux nouvelles portes d’entrée sont les fiches publiques HorsCiné et la recherche fédérée Sepia Search. Les résultats d’Internet Archive, de Wikidata et d’Europeana n’ont pas été ajoutés au catalogue.

## Recherche reproductible

| Service | Observation | Usage retenu |
|---|---|---|
| [HorsCiné](https://horscine.org/wp-json/wp/v2/film?metrage=66&per_page=100) | 40 fiches de longs métrages. 19 avec une clause NC, 13 marquées domaine public, 1 CC0 et 7 autres avec une licence CC dépourvue de NC. | Recherche gratuite de fiches et de crédits. Le site renvoie aux hébergeurs. Les titres en français comprennent des films muets ou sous-titrés. [Licences](https://horscine.org/wp-json/wp/v2/licence?per_page=100) |
| [Sepia Search](https://joinpeertube.org/fr/news/release-sepiasearch) | Les requêtes publiques « film » et « documentaire » renvoient respectivement 59 et 55 résultats avant dédoublonnage. | Recherche dans plusieurs instances PeerTube. Métadonnées déclaratives. Les conférences, copies douteuses et doublons ne comptent pas comme des titres. |
| [Internet Archive](https://archive.org/developers/search.html) | 420 identifiants distincts dans la sélection en langue française. 378 sans champ licenseurl, 36 avec une mention de domaine public ou CC0, 4 sous NC, 2 marqués BY ou BY-ND. | Pistes de recherche. La collection feature_films contient aussi des films très courts, des œuvres muettes et des titres en plusieurs langues. L’étiquette ne prouve ni les droits en RDC ni un accord d’hébergement commercial. |
| [Wikidata](https://query.wikidata.org/) et [WikiFlix](https://www.wikidata.org/wiki/Help:WikiFlix) | 22 lignes pour la requête ciblée ci-dessous. | Liens vers des vidéos qui peuvent être des extraits. Éviter de recompter une source Commons. |
| [Europeana](https://pro.europeana.eu/page/get-api) | Clé gratuite sur inscription. Réponse HTTP 401 sans clé. [Recherche](https://europeana.atlassian.net/wiki/spaces/EF/pages/2385739812/Search) avec TYPE:VIDEO, media=true et reusability=open. | À examiner pour les archives. Vérifier la licence de la vidéo et les conditions de l’institution source. |
| [Vimeo](https://help.vimeo.com/hc/fr/articles/12427702473105-Pr%C3%A9requis-techniques-et-de-d%C3%A9veloppement-pour-l-API) | La recherche API a répondu 401 sans authentification. Le [filtre CC](https://help.vimeo.com/hc/en-us/articles/12427640357905-Can-I-search-by-Creative-Commons-licenses) aide à rechercher des licences. | Vérifier l’auteur, la piste audio, les domaines d’intégration permis et les droits. |
| [Dailymotion](https://faq.dailymotion.com/hc/fr/articles/203657246) | Programme de monétisation sur site avec activation, domaine vérifié et ads.txt. [Tipalti](https://faq.dailymotion.com/hc/en-us/articles/38070083280786-Register-your-payment-information-with-Tipalti) traite notamment les paiements Creators et Edge et [liste les IP de la RDC comme bloquées](https://help.tipalti.com/hc/en-us/articles/30607372994071-Security-practices). | Aucun retrait en RDC validé. Obtenir une confirmation du programme applicable et des droits sur les vidéos de tiers avant de compter sur ces revenus. |
| [glomex](https://www.glomex.com/en/publishers/) | Offre éditeur annoncée sans frais initiaux avec partage de revenus. [Réseau principalement germanophone](https://www.glomex.com/en/faq/faq-content-provider/). | Partenariat distinct d’une API publique. Catalogue VF et paiement en RDC non confirmés. |
| [ARTE](https://corporate.arte.tv/fr/conditions-generales-dutilisation-cgu/), [TV5MONDEplus](https://www.tv5mondeplus.com/fr/page/conditions-generales-d-utilisation), [ONF](https://help.nfb.ca/terms/) et [Crunchyroll](https://www.crunchyroll.com/fr/tos/) | Les conditions grand public limitent l’exploitation commerciale. ARTE interdit notamment l’avantage financier tiré de son intégration. | Écartés de la version monétisée en l’absence d’autorisation adaptée. |
| [Watchmode](https://api.watchmode.com/pricing), [TMDB](https://developer.themoviedb.org/docs/faq), [AniList](https://docs.anilist.co/guide/introduction) | Disponibilité, données et liens. Les offres gratuites de Watchmode et TMDB visent les usages non commerciaux. | Ne fournissent pas de licence de diffusion des œuvres complètes. |

Les chiffres sont un instantané des requêtes ci-dessous au 19 décembre 2026. Ils ne s’additionnent pas. Les libellés et les licences doivent être recontrôlés avant publication.

- Sepia Search, [recherche de films](https://sepiasearch.org/api/v1/search/videos?languageOneOf=fr&licenceOneOf=1&licenceOneOf=2&licenceOneOf=3&licenceOneOf=7&durationMin=3600&search=film&count=100). Remplacer film par documentaire pour la seconde recherche. Les recherches « anime » et « web-série » renvoyaient beaucoup de bruit, par exemple des ateliers pour apprendre à animer une réunion.
- Internet Archive, endpoint `https://archive.org/advancedsearch.php`, tri `identifier asc`, 650 lignes demandées et requête `mediatype:movies AND (language:fre OR language:fra OR language:French OR language:fr) AND collection:feature_films`. Champs examinés dans les résultats, identifiant, titre, créateur, langue, licence, durée et collection.
- Wikidata, requête SPARQL de découverte ciblée sur les films avec une langue originale française et une vidéo associée.

```sparql
SELECT ?film ?title ?video WHERE {
  ?film wdt:P31 wd:Q11424; wdt:P364 wd:Q150; wdt:P10 ?video; rdfs:label ?title .
  FILTER(LANG(?title)="fr")
} LIMIT 200
```

## Modèle de revenus à évaluer

Commencer par des critiques ou dossiers originaux sur le cinéma francophone, avec un parrainage local clairement identifié et séparé des lecteurs. Aucun revenu par vue n’est garanti. Ne pas vendre l’accès aux vidéos tierces ni superposer des publicités aux lecteurs. Pour [YouTube](https://developers.google.com/youtube/terms/developer-policies?hl=fr), la valeur propre de la page doit justifier la vente publicitaire indépendamment des données et vidéos YouTube.

Avant d’activer une monétisation, consigner par titre le détenteur des droits, la source, les crédits, la version de licence, les droits de doublage et de musique, le territoire CD, la permission de l’hébergeur pour cet usage et les conditions de paiement. Vérifier une lecture sur un réseau congolais. Une mention commerciale ne remplace aucune de ces vérifications.

Les licences [CC BY](https://creativecommons.org/licenses/by/4.0/deed.fr), [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/deed.fr) et [CC BY-ND](https://creativecommons.org/licenses/by-nd/4.0/deed.fr) peuvent autoriser des usages commerciaux sous conditions. La clause NC les exclut. La mention [domaine public](https://creativecommons.org/publicdomain/mark/1.0/deed.fr) exige une vérification territoriale. Les informations du lecteur et les fiches des œuvres restent consultables dans chaque fenêtre de lecture.
