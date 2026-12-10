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
- Construction de rapports à partir des quatre fixtures synthétiques (coup droit, service, joueur immobile, faible visibilité).
- Test de frontière de visibilité à 0,45, aligné sur l’implémentation Edge historique (`visibility > 0.45`).

## État de la parité

La comparaison du code Edge historique avec le module local a révélé une différence à la frontière de visibilité : le module local utilisait `>= 0.45`, alors que l’Edge utilise `> 0.45`. Le module local a été corrigé et un test verrouille désormais ce comportement. Les autres champs et règles de construction du rapport ont été comparés au code Edge et les fixtures synthétiques couvrent les principaux profils.

La parité de sortie sur des rapports réels n’est toutefois pas certifiée : aucune fixture historique anonymisée n’a été fournie. Les fixtures synthétiques valident le contrat et les règles, mais ne remplacent pas une comparaison champ par champ sur des rapports historiques.

Aucune fixture réelle n'a été créée car aucune donnée historique anonymisée n'a été fournie dans cette branche. Ne pas inventer des exemples présentés comme historiques.

## Sécurité du déploiement

Cette branche reste isolée. `src/app.js` continue d'appeler `analyze-tennis-video`. Aucun changement de production, de Supabase ou de déploiement n'est effectué.

## Validation restante

1. Fournir des exemples anonymisés de pose/report issus de l'historique pour comparer les sorties exactes champ par champ.
2. Vérifier les parcours iPhone Safari sur appareil réel et navigateur coach/joueur.
3. Ne basculer le parcours qu'après parité démontrée et validation manuelle.
