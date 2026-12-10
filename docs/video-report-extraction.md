# Rapport vidéo local — extraction de compatibilité

- Module de rapport : `src/domain/video-report.js`.
- Module de normalisation : `src/domain/video-pose-normalization.js`.
- Orchestrateur local : `src/domain/video-analysis-pipeline.js`.
- Adaptateur de persistance préparatoire : `src/services/video-analysis.js`.
- Tests dédiés dans les fichiers `*.test.js` correspondants.
- `normalizeVideoPose()` reprend le contrat de normalisation de l'Edge historique : limites d'images et de repères, champs autorisés, valeurs numériques finies, bornes de visibilité, tri des horodatages, validation des overlays, métriques, calibration et résumé.
- La normalisation, la construction du rapport et la segmentation sont pures et exécutables localement, sans Supabase, Deno, DOM ou appel réseau.
- L'adaptateur accepte le mécanisme de sauvegarde existant par injection : il réutilise donc le contrôle optimiste `updated_at` déjà présent dans `patchVideoAnalysisResult()`, au lieu d'introduire une écriture Supabase parallèle.
- La fonction Edge historique et le parcours de production restent inchangés.

## Tests ajoutés

- Structure de sortie et valeurs par défaut.
- Frames invalides, limites de frames/landmarks et tri temporel.
- Nettoyage et bornage des valeurs.
- Validation des overlays JPEG et sélection du meilleur overlay.
- Conservation des métriques et de la calibration.
- Contrat de confiance et règles pédagogiques du rapport.
- Construction de rapports à partir des quatre fixtures synthétiques (coup droit, service, joueur immobile, faible visibilité).
- Test de frontière de visibilité à 0,45, aligné sur l’implémentation Edge historique (`visibility > 0.45`).
- Orchestration de bout en bout, absence de phases fabriquées pour un joueur immobile, pose indisponible et absence de mutation des données d'entrée.
- Adaptateur de sauvegarde : conservation de `local_request`, refus des poses insuffisantes et utilisation obligatoire du mécanisme de sauvegarde sécurisé injecté.

## État de la parité

La comparaison du code Edge historique avec le module local a révélé une différence à la frontière de visibilité : le module local utilisait `>= 0.45`, alors que l’Edge utilise `> 0.45`. Le module local a été corrigé et un test verrouille désormais ce comportement. Les autres champs et règles de construction du rapport ont été comparés au code Edge et les fixtures synthétiques couvrent les principaux profils.

La parité de sortie sur des rapports réels n’est toutefois pas certifiée : aucune fixture historique anonymisée n’a été fournie. Les fixtures synthétiques valident le contrat et les règles, mais ne remplacent pas une comparaison champ par champ sur des rapports historiques.

Aucune fixture réelle n'a été créée car aucune donnée historique anonymisée n'a été fournie dans cette branche. Ne pas inventer des exemples présentés comme historiques.

## Préparation de la persistance locale

L'adaptateur `saveLocalVideoAnalysis()` prépare la construction du rapport sur l'appareil puis transmet le résultat à une fonction de sauvegarde injectée. Il ne crée pas de client Supabase, ne modifie pas les règles RLS et n'effectue aucun appel réseau par lui-même. Lors du branchement applicatif, l'appelant devra lui fournir `patchVideoAnalysisResult()` afin de conserver le contrôle optimiste et le filtrage par coach propriétaire.

L'adaptateur est maintenant raccordé à `runStoredVideoPoseAnalysis()` dans `src/app.js`, derrière `LOCAL_VIDEO_REPORT_ENABLED = false`. Le mode local reste donc désactivé par défaut et le parcours courant continue d'utiliser la fonction Edge historique. Pour une recette isolée, le drapeau peut être activé sur cette branche uniquement après vérification des prérequis. Si le mode local est activé et échoue, l'application ne bascule pas automatiquement vers l'Edge : cela évite d'envoyer silencieusement les données de pose au service distant. La gestion d'erreur existante marque l'analyse comme échouée et conserve la vidéo privée pour une nouvelle tentative.

## Sécurité du déploiement

Cette branche reste isolée. `src/app.js` continue d'appeler `analyze-tennis-video`. Aucun changement de production, de Supabase ou de déploiement n'est effectué.

## Validation restante

1. Fournir des exemples anonymisés de pose/report issus de l'historique pour comparer les sorties exactes champ par champ.
2. Vérifier les parcours iPhone Safari sur appareil réel et navigateur coach/joueur.
3. Recetter le branchement applicatif en prévisualisation isolée en activant explicitement `LOCAL_VIDEO_REPORT_ENABLED` sur une branche dédiée, puis tester le flux complet coach/joueur.
4. Ne basculer le parcours qu'après parité démontrée et validation manuelle.
