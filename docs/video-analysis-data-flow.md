# Architecture cible — analyse vidéo locale et persistance Supabase

Statut : proposition d'architecture à valider avant modification du parcours d'analyse.
Périmètre : découpage automatique des gestes de tennis, sans fournisseur d'IA externe.

## 1. Décision d'architecture

- L'inférence vidéo, l'extraction des repères, les calculs de mouvement, la segmentation et la construction du rapport sont exécutés dans le navigateur/appareil du coach.
- Supabase reste le stockage privé des vidéos, résultats, annotations et métadonnées nécessaires à l'historique et à la synchronisation multi-appareils.
- Le navigateur écrit les résultats par les API Supabase authentifiées, sous les politiques RLS existantes.
- Aucune vidéo, image ou donnée d'analyse n'est envoyée à OpenAI ou à un autre fournisseur d'inférence.
- Le partage joueur reste explicite et ne donne aucun droit d'édition au joueur.

## 2. Flux actuel observé dans le dépôt (branche main auditée)

Fichiers inspectés : `src/app.js`, `src/domain/video-pose.js`, `supabase/functions/analyze-tennis-video/index.ts`, `docs/video-analysis-acceptance.md`.

1. Le navigateur envoie la vidéo originale au bucket privé `coach-in-videos`.
2. Il crée une ligne `coach_video_analyses` avec le contexte sélectionné dans `analysis_result.local_request`.
3. `analyzeVideoPose()` réalise l'analyse MediaPipe localement.
4. `runStoredVideoPoseAnalysis()` transmet ensuite à `analyze-tennis-video` le tableau des frames (33 landmarks par frame), angles, mesures, horodatages et images annotées encodées en JPEG, ainsi que le contexte du coup.
5. La fonction Edge normalise les données, construit `buildLocalReport()` côté serveur et écrit `analysis_result`, `status`, `confidence`, `model_name` et les dates.
6. La reprise télécharge la vidéo depuis le bucket privé puis répète l'analyse locale.
7. Les annotations, commentaires horodatés et listes de contrôle utilisent déjà une écriture directe du navigateur dans `analysis_result`, via `patchVideoAnalysisResult()` qui applique un contrôle optimiste sur `updated_at`.

Constat : l'inférence MediaPipe est locale, mais le tableau complet des résultats de pose et les images encodées sont actuellement transmis à la fonction Edge. Le rapport est également construit côté serveur. Ce n'est pas nécessaire pour atteindre l'architecture choisie.

## 3. Données à stocker

### 3.1 Métadonnées de l'analyse
- Identifiants de l'analyse, du coach propriétaire et du joueur associé.
- Titre, type de coup, thème et critère choisis par le coach.
- Durée de la vidéo, type MIME, taille et chemin privé.
- Fenêtre d'analyse (début/fin), date, statut, version du format et version des moteurs.
- Angle de caméra et latéralité, lorsque renseignés.

### 3.2 Observations automatiques locales
- Repères corporels MediaPipe échantillonnés et visibilité.
- Angles et métriques 2D calculés.
- Événements cinématiques détectés et scores de confiance.
- Segments candidats avec bornes temporelles, type de phase, méthode et éléments justificatifs.
- Images clés réellement exportées, uniquement si elles sont utiles à la consultation ou à l'annotation.

### 3.3 Revue et contenu coach
- Bornes temporelles corrigées et libellés validés.
- Statut de validation par phase et validation globale.
- Annotations manuelles, commentaires horodatés, checklist, exercice et objectif choisis.
- Partage explicite avec le joueur et dates associées.

### 3.4 À ne pas stocker / transférer
- Images intermédiaires de chaque frame sans besoin produit explicite.
- Flux vidéo vers des services d'IA tiers.
- Jetons d'accès ou secrets dans `analysis_result`.
- Logs contenant des images, landmarks complets ou contenu vidéo.

## 4. Contrat de données versionné

Conserver la colonne JSONB `analysis_result` pour compatibilité historique et ajouter progressivement un espace de noms versionné, sans remplacer les champs existants :

```json
{
  "analysis_schema_version": 2,
  "processing": {
    "execution": "device_local",
    "pose_engine": "mediapipe",
    "pose_model_version": "pinned-version",
    "segmentation_engine": "coach-in-local",
    "segmentation_version": "1.0"
  },
  "local_request": {},
  "pose_analysis": {},
  "automatic_observations": {
    "events": [],
    "phases": []
  },
  "coach_review": {
    "validated": false,
    "phases": [],
    "annotations": [],
    "timestamped_notes": []
  },
  "sharing": {
    "shared_with_player": false
  }
}
```

Ceci est un contrat cible illustratif. Les noms de champs existants et les structures consommées par l'interface doivent être conservés ou migrés avec un adaptateur. Ne pas dupliquer `shared_with_player` dans JSONB si la colonne SQL reste la source de vérité.

## 5. Contrat des phases

Chaque phase automatique doit au minimum contenir :
- `id` stable ;
- `type` machine et `label` d'affichage ;
- `start_seconds` et `end_seconds` ;
- `confidence` et `evidence` ;
- `source: "automatic_local"` ;
- `status: "to_review"` ;
- `coach_validated: false`.

La revue du coach doit être distincte : bornes corrigées, libellé validé, statut et date de validation. Ne jamais écraser silencieusement la proposition initiale. Un joueur ne peut ni éditer ni valider ces éléments.

## 6. Cible des responsabilités applicatives

- `video-pose.js` : extraction des landmarks.
- `video-motion.js` : séries temporelles et signaux de mouvement.
- `video-event-detector.js` : événements candidats.
- `video-segmentation.js` : construction et normalisation des phases.
- `video-report.js` : génération locale du rapport et des observations pédagogiques.
- `video-persistence.js` : lecture/écriture Supabase authentifiée, gestion des versions et reprise.
- `video-timeline.js` / `phase-editor.js` : présentation et correction coach.

Les modules métier ne doivent pas dépendre de Supabase ou du DOM. La couche de persistance adapte les objets métier au schéma existant.

## 7. Transition sans régression

### Étape A — tests de caractérisation
- Figer des exemples de payload actuels et rapports Edge représentatifs.
- Vérifier les écrans coach et joueur qui lisent `analysis_result`.
- Tester l'accès RLS et le partage explicite avec Axel, Margaux et un joueur.
- Tester reprise, annotations, notes horodatées, comparaison vidéo et suppression.

### Étape B — rapport construit localement
- Extraire `buildLocalReport()` et ses fonctions auxiliaires dans un module métier pur JavaScript.
- Ajouter des tests unitaires comparant les rapports produits localement aux rapports historiques sur les mêmes fixtures.
- Ne pas changer encore le contrat de stockage.

### Étape C — persistance directe RLS
- Remplacer l'envoi du payload pose à la fonction Edge par l'appel à la couche de persistance du navigateur.
- Écrire le rapport via l'accès authentifié et les politiques RLS existantes, en conservant le contrôle optimiste `updated_at`.
- Garder les mises à jour de statut et les erreurs cohérentes.
- Vérifier qu'aucune donnée de pose ou image n'est incluse dans les logs réseau non nécessaires.
- Ne retirer/désactiver la fonction Edge qu'après comparaison des résultats et tests complets ; conserver le chemin de compatibilité historique pendant la transition.

### Étape D — segmentation
- Enrichir le résultat local avec `automatic_observations.events` et `automatic_observations.phases`.
- Afficher les phases comme propositions à valider.
- Enregistrer séparément les corrections du coach.

### Étape E — recette
- Vidéos nouvelles et anciennes.
- Reprise après interruption.
- Appareil iPhone et navigateur desktop.
- Séparation stricte Axel/Margaux.
- Partage joueur explicite et lecture seule.
- Pas de régression sur annotations, notes, comparaison et suppression.

## 8. Garde-fous sécurité et confidentialité

- Ne jamais assouplir les politiques RLS ni les règles du bucket privé pour simplifier la persistance.
- Toutes les écritures sont filtrées par l'identité du coach connecté et l'identifiant de l'analyse.
- Les permissions joueur restent limitées aux analyses explicitement partagées.
- Les URLs signées, si utilisées pour lecture, doivent être temporaires et ne pas devenir des chemins publics persistants.
- La suppression doit supprimer les objets Storage associés uniquement après vérification de propriété et sans affecter d'autres analyses.
- Les données de pose sont des observations techniques personnelles : accès limité au coach propriétaire et au joueur uniquement après partage explicite.
- Épingler les versions des bibliothèques et modèles ; servir les ressources depuis l'infrastructure contrôlée par Coach In.

## 9. Hors périmètre de cette étape

- Aucune migration SQL.
- Aucune modification du flux de production.
- Aucun changement des politiques RLS, du bucket ou des relations coach-joueur.
- Aucun retrait de la fonction Edge.
- Aucun déploiement.

Cette architecture doit d'abord être validée par les tests de caractérisation avant toute bascule applicative.
