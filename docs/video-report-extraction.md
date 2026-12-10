# Rapport vidéo local — extraction de compatibilité

- Module de rapport : `src/domain/video-report.js`.
- Module de normalisation : `src/domain/video-pose-normalization.js`.
- `normalizeVideoPose()` reprend le contrat de normalisation de l'Edge historique : limites d'images et de repères, champs autorisés, valeurs numériques finies, bornes de visibilité, tri des horodatages, validation des overlays, métriques, calibration et résumé.
- La normalisation et la construction du rapport sont pures et exécutables localement, sans Supabase, Deno, DOM ou appel réseau.
- La fonction Edge historique et le parcours de production restent inchangés.

## Tests ajoutés

- Structure de sortie et valeurs par défaut.
- Frames invalides, limites de frames/landmarks et tri temporel.
- Nettoyage et bornage des valeurs.
- Validation des overlays JPEG et sélection du meilleur overlay.
- Conservation des métriques et de la calibration.
- Contrat de confiance et règles pédagogiques du rapport.

## État de la parité

La copie de la normalisation est alignée sur le code Edge actuellement présent dans `main`, mais la parité complète du rapport doit encore être certifiée sur des fixtures historiques anonymisées. Les tests synthétiques vérifient le contrat et les cas limites ; ils ne constituent pas une preuve sur les données réelles.

Aucune fixture réelle n'a été créée car aucune donnée historique anonymisée n'a été fournie dans cette branche. Ne pas inventer des exemples présentés comme historiques.

## Sécurité du déploiement

Cette branche reste isolée. `src/app.js` continue d'appeler `analyze-tennis-video`. Aucun changement de production, de Supabase ou de déploiement n'est effectué.

## Validation restante

1. Fournir des exemples anonymisés de pose/report issus de l'historique pour comparer les sorties exactes.
2. Comparer les rapports Edge et locaux champ par champ avec une règle explicite pour les champs temporels générés.
3. Vérifier les parcours iPhone Safari et navigateur coach/joueur.
4. Ne basculer le parcours qu'après parité démontrée et validation manuelle.
