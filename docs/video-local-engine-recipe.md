# Recette complète — moteur vidéo local Coach In

Statut : préparation de recette sur la branche `feature/automatic-video-segmentation`.
Périmètre : moteur local, sauvegarde privée, revue coach et partage explicite joueur.
Interdictions pendant cette recette : aucun merge, aucun déploiement, aucune activation en production, aucune modification de schéma/RLS/Storage.

## 1. Objectif et règles de décision

La recette doit démontrer que :
- l'inférence MediaPipe, la normalisation, le rapport et la segmentation sont exécutés dans le navigateur ;
- aucun fichier vidéo, frame, image, landmark ou payload d'analyse n'est envoyé à un fournisseur d'IA externe ;
- la persistance passe par le mécanisme authentifié existant, limité au coach propriétaire ;
- le coach peut contrôler et corriger les propositions avant partage ;
- le joueur ne voit que les résultats explicitement partagés et ne peut rien modifier ;
- le parcours historique reste intact tant que le mode local n'est pas activé dans une prévisualisation isolée.

**Règle de vérité pédagogique :** la segmentation actuelle est une proposition temporelle basée sur l'énergie de mouvement 2D des repères corporels. Elle ne détecte pas de façon certifiée le contact balle-raquette, le rebond, le lancer, ni les phases biomécaniques exactes. Les libellés de phases sont donc des repères à vérifier, pas une analyse technique autonome. Les mesures 2D ne sont pas un diagnostic.

## 2. Préconditions et environnement

- Branche dédiée : `feature/automatic-video-segmentation` ou branche de recette dérivée.
- `LOCAL_VIDEO_REPORT_ENABLED` reste à `false` sur toute branche destinée à la production.
- Pour les essais locaux activés, utiliser uniquement une prévisualisation isolée et des comptes/données de test autorisés.
- Deux coachs de test distincts (équivalents Axel et Margaux), deux joueurs associés séparément et un compte joueur non associé.
- Vérifier que les tests n'utilisent ni les comptes réels des joueurs, ni des vidéos identifiantes sans autorisation.
- Utiliser d'abord les fixtures synthétiques du dépôt, puis des vidéos réelles anonymisées/autorisées.
- Enregistrer pour chaque exécution : commit SHA, navigateur/version, appareil, OS, format, taille, durée, angle caméra, latéralité, statut final et résultat attendu/obtenu.

### Jeu de vidéos de recette

| ID | Séquence | But | Résultat attendu |
|---|---|---|---|
| V01 | Coup droit, joueur entier, caméra stable | Cas nominal | Pose exploitable ; rapport descriptif ; phases seulement proposées |
| V02 | Service, vue de profil | Protocole service | Vocabulaire service ; aucune certitude sur lancer/contact |
| V03 | Revers, vue arrière | Vue différente | Mesures affichées comme 2D dépendantes du cadrage |
| V04 | Joueur partiellement masqué | Visibilité faible | Confiance abaissée ou analyse refusée ; aucun diagnostic |
| V05 | Joueur immobile / vidéo sans mouvement | Faux positif | Segmentation indisponible ; aucune phase inventée |
| V06 | Corps ou pieds hors cadre | Cadrage insuffisant | Message explicite ; aucune conclusion biomécanique |
| V07 | Vidéo courte, cadence variable | Temps et décodage | Horodatages cohérents ; pas de promesse d'accès à chaque image encodée |
| V08 | Vidéo longue (fenêtre 1–15 s) | Fenêtre de calcul | Seule la fenêtre demandée est analysée ; original conservé |
| V09 | Vidéo très volumineuse proche de la limite | Mémoire mobile | Pas de gel durable ; erreur claire si limite dépassée |
| V10 | Même geste filmé deux fois | Reproductibilité | Résultats descriptifs comparables ; aucune note automatique de progrès |

Les vidéos réelles doivent être filmées avec consentement. Les fixtures synthétiques ne valident ni la précision sportive ni la biomécanique.

## 3. Tests automatiques — à exécuter sur chaque commit de recette

### A. Domaine et moteur
- `npm test` : tous les tests unitaires.
- Node 20 et Node 22 : succès.
- Vérifier les cas déjà couverts : données nulles/malformées, timestamps invalides/dupliqués, repères invisibles, valeurs non finies, overlays incorrects/surdimensionnés, couverture négative, joueur immobile, faible visibilité, absence de mutation des entrées.
- Vérifier que les segments ont des bornes finies, triées, dans la durée de la séquence, et des durées non négatives.
- Vérifier que toute proposition porte un statut à revoir et une exigence de validation coach.
- Vérifier que la confiance décrit la qualité de détection, jamais la justesse d'un diagnostic tennis.
- Vérifier que les erreurs de pose insuffisante ne déclenchent aucune écriture de rapport.

### B. Adaptateur et persistance
- Le callback de persistance est obligatoire.
- Le patch conserve `local_request` et les données de revue déjà présentes.
- Le statut passe à `completed` uniquement après sauvegarde confirmée.
- Une pose indisponible ou avec moins de trois frames est refusée.
- Une donnée de pose sérialisée au-delà de 7 Mo est refusée sans troncature silencieuse.
- Une erreur de sauvegarde remonte à l'appelant ; aucun fallback Edge automatique.
- La sauvegarde réelle doit utiliser `patchVideoAnalysisResult()` et donc le contrôle optimiste `updated_at` + filtre `coach_id`.

### C. Navigateur automatisé
- QA Chromium et WebKit (profil iPhone) : authentification, invitation, séparation des rôles et navigation.
- Ajouter/valider un test de non-régression qui confirme que le drapeau local est désactivé par défaut.
- En mode local activé sur preview, intercepter les requêtes réseau et vérifier qu'aucun appel à `analyze-tennis-video`, OpenAI ou autre fournisseur d'inférence n'est émis.
- Ne pas considérer les tests WebKit comme un essai sur iPhone physique.

## 4. Recette fonctionnelle de bout en bout — coach

Pour chaque V01, V02 et V04 à V09 :

1. Se connecter avec le coach propriétaire.
2. Ouvrir Analyse vidéo et sélectionner un joueur qui lui est effectivement associé.
3. Choisir titre, thématique, critère exact du catalogue, type de coup, latéralité et angle caméra.
4. Importer ou filmer la vidéo ; confirmer que la sélection du fichier ne soumet pas le formulaire.
5. Vérifier format MP4/MOV/WEBM, taille maximale 250 Mo, durée maximale 10 minutes et fenêtre d'analyse 1–15 secondes.
6. Lancer l'analyse locale ; vérifier que la page reste utilisable et que l'état de progression est compréhensible.
7. Vérifier les images/repères réellement disponibles, les angles 2D, la visibilité, les limites et la confiance.
8. Examiner les phases proposées : début/fin, ordre, durée, libellé et avertissement. Corriger ou rejeter toute proposition incohérente. Ne pas traiter « accélération » ou « prise de balle estimée » comme un contact détecté.
9. Vérifier que le rapport distingue clairement mesures automatiques, suggestions pédagogiques et décisions du coach.
10. Ajouter une annotation, une note horodatée et une validation de checklist ; enregistrer puis recharger la page.
11. Vérifier la persistance des annotations, notes, phases/revue et checklist après rechargement et reconnexion.
12. Partager explicitement avec le joueur ; vérifier la confirmation et la date de partage.
13. Relancer la page et vérifier que l'analyse n'est pas partagée avant l'action explicite.

### Contrôles de reprise et erreurs
- Interrompre le navigateur après le stockage de l'original mais avant la fin du calcul : la vidéo doit rester listée et relançable.
- Simuler perte réseau pendant la sauvegarde : ne pas afficher « terminé » si l'écriture n'a pas été confirmée.
- Simuler conflit `updated_at` : le mécanisme de reprise doit éviter d'écraser les annotations concurrentes ; message clair si les quatre tentatives échouent.
- Simuler mémoire insuffisante / décodage impossible / modèle MediaPipe indisponible : message compréhensible, vidéo conservée, aucun faux rapport terminé.
- En mode local, confirmer qu'une erreur ne déclenche jamais le service Edge.

## 5. Recette fonctionnelle — joueur et séparation multi-coach

- Avant partage : le joueur associé ne voit pas le bilan ni les images/annotations privées.
- Après partage explicite : le joueur associé peut consulter le résultat autorisé.
- Le joueur ne voit aucun bouton ou formulaire d'édition ; tentatives directes d'écriture refusées par RLS.
- Un joueur non associé ne voit ni la ligne d'analyse, ni la vidéo, ni les images, ni les commentaires.
- Le coach B ne voit/modifie/supprime pas les analyses privées du coach A ; et inversement.
- Le coach propriétaire conserve la possibilité de modifier, dépublier ou supprimer selon les règles actuelles.
- Tester les liens directs, rechargements, sessions expirées et changement de compte sur le même appareil.
- Confirmer que le partage d'une analyse ne partage pas les autres analyses du joueur.

## 6. Confidentialité et réseau

Sur une preview de recette, inspecter l'onglet réseau et les journaux :
- L'upload de l'original vers le bucket privé `coach-in-videos` est attendu dans l'architecture actuelle.
- Les appels Supabase authentifiés de métadonnées et de persistance sont attendus.
- Le calcul MediaPipe et la construction du rapport doivent s'exécuter dans le navigateur.
- Aucun payload de pose/frame/overlay ne doit être envoyé à `analyze-tennis-video`.
- Aucun fichier ou donnée vidéo/pose ne doit être envoyé à OpenAI, à un service d'IA tiers ou à un outil d'analytics.
- Aucun contenu vidéo, landmark, image base64, email joueur ou jeton ne doit apparaître dans les logs.
- Les ressources MediaPipe chargées depuis CDN/Google sont des dépendances de modèle/runtime, pas un service d'inférence ; pour une recette hors-ligne complète, il faudra les auto-héberger et épingler leurs versions. Cette étape est distincte de l'absence d'IA cloud.

Important : « 100 % local » désigne ici le calcul/inférence. L'original et les résultats sont synchronisés dans le stockage privé Supabase conformément à l'architecture retenue ; ils ne restent donc pas exclusivement sur l'appareil.

## 7. Essai physique iPhone Safari obligatoire

Sur un iPhone réel, pas seulement WebKit simulé :
- importer depuis Photos un MP4, un MOV et, si disponible, un WEBM ;
- filmer directement depuis l'application si ce parcours est proposé ;
- tester une vidéo de 5–12 secondes et une vidéo proche de 250 Mo (si appareil/espace le permet) ;
- verrouiller/déverrouiller l'écran, passer en arrière-plan, revenir depuis Photos, changer d'onglet ;
- vérifier que le fichier sélectionné n'est pas perdu lors des rafraîchissements ;
- surveiller chauffe, mémoire, durée du calcul, autonomie et blocages ;
- vérifier lecture ralentie, pas image, annotations tactiles, notes horodatées et persistance ;
- tester orientation portrait/paysage, caméra fixe/mobile et corps entier dans le cadre ;
- vérifier partage joueur depuis un second appareil/session.

Consigner modèle iPhone, version iOS, version Safari, taille/durée de chaque fichier et temps de calcul. Ne pas extrapoler à tous les iPhone depuis un seul appareil.

## 8. Critères d'acceptation et blocage

La recette est **acceptée** uniquement si :
- tous les tests Node 20/22 et les tests navigateur requis sont verts ;
- aucun appel d'inférence distant ni transfert de payload de pose à l'Edge n'est observé en mode local ;
- aucune fuite inter-coach ou vers un joueur non autorisé n'est observée ;
- l'accès joueur reste strictement en lecture seule après partage ;
- les annotations, notes, phases revues et rapports survivent à la relecture ;
- les erreurs, reprises et conflits ne corrompent pas les données ;
- un essai iPhone physique est réalisé et consigné ;
- la comparaison de rapports réels anonymisés avec les sorties historiques est effectuée, ou la non-parité est explicitement acceptée comme changement fonctionnel par le responsable produit.

**Blocage immédiat** en cas de fuite de données, écriture cross-coach, partage implicite, appel d'IA distant, fallback Edge silencieux, rapport marqué terminé sans persistance confirmée, ou diagnostic tennis présenté comme certain.

La recette reste **non concluante** tant qu'il manque les vidéos réelles autorisées, les essais iPhone physique ou la preuve de parité/acceptation de changement.

## 9. Rapport de recette à remplir

| Champ | Valeur |
|---|---|
| Commit testé | À renseigner |
| Preview / URL isolée | À renseigner |
| Navigateur / OS | À renseigner |
| Appareil physique | À renseigner |
| Fichier(s) et consentement | À renseigner |
| Résultat Node 20 / 22 | À renseigner |
| Résultat Chromium / WebKit | À renseigner |
| Résultat réseau / confidentialité | À renseigner |
| Résultat coach propriétaire | À renseigner |
| Résultat coach non propriétaire | À renseigner |
| Résultat joueur partagé / non partagé | À renseigner |
| Reprise / erreurs / conflit | À renseigner |
| Parité rapports réels | À renseigner |
| Décision finale et validateur | À renseigner |

## 10. État de préparation actuel

- [x] Modules de normalisation, rapport, segmentation, orchestration et adaptateur présents.
- [x] Fixtures synthétiques et tests de domaine présents.
- [x] Adaptateur branché dans `src/app.js` derrière un drapeau désactivé par défaut.
- [x] Aucun fallback Edge automatique lorsque le mode local est activé.
- [ ] Interface de revue/édition de la segmentation automatique : à vérifier et compléter avant recette utilisateur ; le rapport est persisté, mais la présence du rendu interactif des segments n'est pas établie par ce branchement.
- [ ] Prévisualisation dédiée avec mode local activé.
- [ ] Vidéos réelles anonymisées/autorisées et rapports historiques pour la comparaison.
- [ ] Test iPhone Safari physique.
- [ ] Recette bout en bout coach/joueur et audit réseau.
- [ ] Validation finale produit avant toute bascule.

Ne pas activer le mode local en production sur la seule base des tests synthétiques ou de la CI.


## Frise interactive des phases — étape préparée sur la branche

La page d’analyse affiche désormais une frise à partir de `analysis_result.video_segmentation.segments` :
- chaque phase est sélectionnable et positionne le lecteur vidéo à son début ;
- le coach associé peut corriger le libellé, le début et la fin, puis choisir « À vérifier » ou « Validée par le coach » ;
- les phases validées sont enregistrées séparément des propositions automatiques dans `video_segmentation.coach_review.segments` ;
- les bornes sont contrôlées et les phases qui se chevauchent sont refusées ;
- le joueur ne voit que les phases validées après partage de la vidéo ; il ne dispose d'aucun contrôle d'édition ;
- le découpage d'origine est conservé comme proposition, sans être écrasé par la revue du coach.

Limites : la frise n'apparaît que lorsqu'un résultat de segmentation existe. Elle ne transforme pas le découpage 2D en détection certifiée des phases biomécaniques ou du contact balle-raquette. La bascule du rapport local reste désactivée (`LOCAL_VIDEO_REPORT_ENABLED = false`) et aucune activation en production n'est prévue dans cette étape.


### Vérification renforcée de la frise (étape suivante)

Le flux de validation de phase a été extrait dans `src/domain/video-phase-review.js` afin d'être testable sans interface ni Supabase. Les tests couvrent :
- correction des libellés et des bornes sans modifier les propositions automatiques ;
- refus des libellés vides, bornes négatives, durées nulles et dépassements de la durée vidéo ;
- refus des chevauchements et acceptation des phases adjacentes ;
- réaffichage des corrections du coach après rechargement ;
- visibilité joueur limitée aux phases validées et uniquement après partage.

La frise coach réutilise désormais les temps corrigés lors de son réaffichage ; le clic sur une phase doit donc viser le temps corrigé, et non le temps initial proposé. Cette étape reste couverte par les tests métier automatisés ; une recette manuelle sur un appareil iPhone réel reste à effectuer.
