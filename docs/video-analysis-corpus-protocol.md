# Coach In — Protocole de constitution du corpus vidéo de référence

Version 1.0 — 21 décembre 2026  
Statut : protocole de collecte et d'annotation ; aucun clip réel n'est inclus dans Git.

## 1. Objectif

Constituer un corpus contrôlé permettant de mesurer séparément :
- la reconnaissance du geste ;
- la détection et le minutage des phases ;
- la détection des événements (lâcher de balle, contact, split-step, premier déplacement) ;
- la qualité des mesures biomécaniques lorsque la caméra et le protocole le permettent.

Le corpus sert à évaluer le système, pas à produire une vérité biomécanique universelle. Une annotation de coach décrit ce qui est visible et interprétable dans un clip donné.

## 2. Unité de données

Une unité = un clip continu de 1 à 20 secondes, un joueur principal, un geste cible clairement défini et une configuration caméra documentée. Un clip contenant plusieurs gestes doit être segmenté en unités distinctes, sans couper les événements nécessaires à l'interprétation.

Ne jamais déposer les vidéos, visages, noms, coordonnées, emails ou consentements signés dans le dépôt Git. Le dépôt ne contient que le protocole, les schémas et des exemples synthétiques. Les vidéos réelles doivent rester dans un stockage privé avec accès limité et politique de conservation définie.

## 3. Consentement, mineurs et confidentialité

- Collecter uniquement des vidéos pour lesquelles le club ou le responsable détient une autorisation explicite, documentée et adaptée à l'usage d'évaluation du modèle.
- Pour un mineur, obtenir l'autorisation du représentant légal et l'accord du jeune selon les règles applicables.
- Ne pas réutiliser une vidéo de cours ou de réseau social par défaut : une autorisation de filmer ou de publier n'implique pas l'autorisation d'entraîner/évaluer un système.
- Utiliser des identifiants pseudonymisés. La table de correspondance identité/ID reste séparée, chiffrée et accessible au seul responsable autorisé.
- Définir avant collecte la finalité, les personnes autorisées, la durée de conservation, la procédure de retrait et de suppression des dérivés.
- Si le statut de consentement n'est pas documenté, ne pas intégrer le clip au corpus exploitable.

## 4. Échantillonnage stratifié

Ne pas collecter uniquement des vidéos de joueurs experts ou de face caméra. Remplir progressivement la matrice ci-dessous. Les quotas sont des objectifs de couverture, pas des critères de qualité scientifique.

### Geste × niveau

| Geste | Débutant/loisir | Intermédiaire | Compétition | Expert |
|---|---:|---:|---:|---:|
| Coup droit | 20 | 20 | 20 | 20 |
| Revers 2 mains | 20 | 20 | 20 | 20 |
| Revers 1 main | 10 | 10 | 10 | 10 |
| Slice | 10 | 10 | 10 | 10 |
| Service | 20 | 20 | 20 | 20 |
| Volée coup droit | 10 | 10 | 10 | 10 |
| Volée revers | 10 | 10 | 10 | 10 |
| Smash | 10 | 10 | 10 | 10 |
| Retour de service | 20 | 20 | 20 | 20 |

### Vues caméra à couvrir

- latérale ;
- arrière ;
- face ;
- oblique.

Chaque geste doit être filmé depuis au moins deux vues compatibles avec ses événements principaux. La vue inconnue ou obstruée est conservée comme catégorie de robustesse, mais ne sert pas à valider une mesure qui exige une vue calibrée.

### Variantes et contexte

Consigner : droitier/gaucher, coup croisé/long de ligne si identifiable, balle entrante (hauteur/vitesse approximative si connue), situation statique/en déplacement, type de balle, surface si pertinente, cadence d'images, résolution, éclairage, occlusions et qualité du suivi balle/raquette.

Ne pas forcer une répartition équilibrée artificielle si les catégories sont rares ; signaler les cellules sous-représentées et ne pas annoncer de performance globale qui les masque.

## 5. Règles d'annotation coach

1. Annoter le geste sans consulter la prédiction du modèle.
2. Confirmer le geste seulement si les indices visibles sont suffisants ; sinon choisir `unknown`.
3. Délimiter les phases avec un début et une fin en millisecondes ; ne pas inventer une frontière lorsque le mouvement est masqué.
4. Annoter chaque événement avec statut `confirmed`, `estimated` ou `not_observable`.
5. Un contact balle-raquette ne peut être confirmé que si la balle et la raquette sont toutes deux suivies visuellement.
6. Ajouter les preuves utilisées : observation directe, pose 2D, suivi raquette, suivi balle, contexte coach.
7. Marquer explicitement visibilité, confiance et qualité. L'incertitude est une annotation valide, pas une erreur.
8. Ne pas annoter un angle 3D à partir d'une seule vue 2D. Mesurer seulement ce que la géométrie de capture autorise.

## 6. Double annotation et arbitrage

- Double annoter au minimum 20 % des clips, tirés au sort dans chaque strate geste × niveau × vue.
- Pour les premiers lots de chaque nouveau geste, double annoter au minimum 30 % jusqu'à stabilisation.
- Les deux coachs annotent indépendamment, sans voir le travail de l'autre ni les prédictions automatiques.
- Mesurer l'accord sur le geste (matrice de confusion et Cohen κ), les frontières de phases (écart absolu en ms et tIoU) et les événements (écart temporel en ms).
- Tout désaccord de geste ou événement critique est arbitré par un troisième coach référent.
- Conserver les annotations initiales et la décision arbitrée ; ne jamais écraser l'historique.
- Si l'accord inter-coachs est faible, corriger le guide d'annotation avant d'évaluer l'IA. Le désaccord humain ne doit pas être caché.

## 7. Séparation apprentissage / validation / test

- Séparer par joueur, jamais par clip uniquement : un joueur ne doit pas apparaître dans plusieurs partitions.
- Recommandation initiale : 60 % développement, 20 % validation, 20 % test verrouillé.
- Conserver également un test externe, si possible filmé dans un autre club/appareil.
- Geler le test avant toute optimisation. Ne pas consulter ses résultats pendant les réglages.
- Rapporter les résultats par geste, niveau, latéralité, vue caméra et qualité vidéo, en plus de la moyenne globale.
- Publier les effectifs par cellule, les données manquantes et les intervalles d'incertitude. Une cellule trop petite est marquée « données insuffisantes ».

## 8. Critères d'acceptation d'un lot

Un lot n'est accepté que si :
- le statut de consentement est documenté ;
- chaque clip respecte la durée maximale et possède un identifiant pseudonymisé ;
- les métadonnées caméra/qualité sont renseignées ;
- les annotations passent le JSON Schema et le validateur sémantique ;
- les gestes confirmés et événements critiques ont une preuve suffisante ;
- la double annotation et l'arbitrage requis sont terminés ;
- les doublons, clips corrompus et fuites entre partitions sont contrôlés.

Un clip incomplet peut être conservé dans un lot « à revoir », mais pas dans le corpus de référence validé.

## 9. Mesures de performance

Rapporter au minimum :
- reconnaissance du geste : accuracy, macro-F1, matrice de confusion ;
- phases : précision, rappel, F1, tIoU moyen et erreur temporelle absolue ;
- événements : précision/rappel et erreur temporelle absolue, tolérance explicitée par événement ;
- mesures biomécaniques : biais, MAE/RMSE et limites d'accord contre une référence instrumentée, uniquement lorsque les deux protocoles sont comparables ;
- résultats stratifiés et intervalle de confiance.

Ne pas annoncer « précision de l'analyse vidéo » sous forme d'un chiffre unique qui mélange classification, phases, événements et mesures biomécaniques.

## 10. Première campagne réaliste

Commencer par un pilote de 90 à 120 clips, avec couverture de tous les gestes, au moins deux vues par geste lorsque possible et un minimum de 20 % de double annotation. Ce pilote sert à tester le protocole et détecter les trous de couverture ; il ne suffit pas à revendiquer une performance généralisable.

Ordre recommandé :
1. Coup droit, revers 2 mains, service et retour.
2. Revers 1 main, slice et volées.
3. Smash et variantes plus rares.
4. Répéter sur de nouveaux joueurs et un second environnement de capture.

## 11. Traçabilité

Pour chaque lot, conserver : version du schéma, version du guide, date, responsables pseudonymisés, nombre de clips par strate, répartition des partitions, taux d'annotations doubles, accords inter-coachs, arbitrages, validation consentement, et empreintes cryptographiques des fichiers vidéo. Les empreintes ne remplacent pas la protection des fichiers.



## Mise à jour du protocole — suivi local des objets et phases multi-articulations

### Détection de balle
- Le modèle EfficientDet Lite0 / COCO est embarqué localement au build et exécuté dans le navigateur via MediaPipe Tasks Vision.
- Seule la classe générique `sports ball` est exploitée. Elle ne constitue pas un modèle spécialisé tennis.
- Les détections sont reliées temporellement par proximité 2D et score. Une image sans détection reste explicitement `not_observable` ; aucune trajectoire n'est interpolée.
- Une détection isolée ne doit pas être présentée comme une trajectoire fiable.

### Suivi de la tête de raquette
- Le coach initialise séparément le suivi en sélectionnant un point sur la tête et un point sur le manche.
- Un suivi local par comparaison de patches d'images tente de retrouver chaque point dans les images suivantes.
- Deux points synchronisés permettent de calculer un axe projeté 2D ; ils ne donnent pas l'orientation 3D du tamis.
- L'initialisation manuelle, les occultations, le flou, les changements d'échelle et la dérive doivent être consignés.

### Proximité balle-raquette
- Les observations doivent être synchronisées temporellement.
- Une proximité calculée dans l'image est un candidat de revue uniquement.
- Aucun contact physique ne peut être confirmé par la seule distance 2D.

### Segmentation des phases
- Le repérage temporel combine le mouvement 2D du poignet dominant, du coude, du centre des épaules, du bassin et une variation de flexion des genoux lorsqu'elle est observable.
- Les phases restent des repères présumés ; le pic de mouvement n'est pas assimilé à l'impact.
- Les cas de visibilité insuffisante ou de cadence irrégulière doivent rester non disponibles plutôt que produire des phases extrapolées.

### Exigences de validation du corpus
Pour chaque vidéo de référence, conserver :
- le geste confirmé par le coach et la latéralité ;
- la vue caméra et les occultations ;
- les phases annotées avec début et fin ;
- les instants de contact confirmés visuellement, sans confondre proximité 2D et impact ;
- les centres de balle et points de raquette observables, avec les images où ils sont occultés ;
- les mesures et la tolérance de référence ;
- les résultats automatiques, les erreurs, les faux positifs et les images non observables.

Ne pas publier de taux de précision global tant que le corpus ne couvre pas plusieurs gestes, niveaux de jeu, latéralités, vues caméra, éclairages, distances et conditions d'occultation.
