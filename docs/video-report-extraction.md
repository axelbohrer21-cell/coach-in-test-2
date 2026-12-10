# Rapport vidéo local — extraction de compatibilité

- Module ajouté : `src/domain/video-report.js`.
- La fonction `buildLocalReport()` reprend la logique de construction du rapport Edge historique. Cette extraction seule ne prouve pas une parité d'exécution.
- Le module ne dépend ni du DOM, ni de Supabase, ni de Deno. Il peut être exécuté dans le navigateur.
- Les helpers de nettoyage et de validation numérique sont locaux au module.
- Les tests couvrent le contrat de sortie, les seuils de confiance, la qualité de capture, les exercices associés aux critères, l'absence de correction sans preuve suffisante et le bornage des métadonnées.

## Correction de segmentation

Les retours précoces de `segmentTennisPhases()` renvoient désormais aussi `confidence: "très faible"`, un état indisponible explicite et une liste de segments vide. Cela évite qu'un résultat incomplet expose une confiance indéfinie.

## État de la parité

La parité n'est pas encore certifiée. La normalisation Edge (`normalizePose`) intervient avant la construction du rapport et doit être couverte par un adaptateur local et des tests de non-régression. Aucun jeu de fixtures historiques anonymisées n'est encore intégré. Les tests synthétiques ne remplacent pas cette comparaison.

## Sécurité du déploiement

Cette branche reste isolée. `src/app.js` continue d'appeler `analyze-tennis-video`. Aucun changement de production, de Supabase ou de déploiement n'est effectué dans cette étape.

## Validation restante

1. Reproduire localement la normalisation des données avec un contrat identique à l'Edge.
2. Ajouter des fixtures anonymisées capturées avant/après normalisation.
3. Comparer les sorties Edge et locales champ par champ, en documentant les différences de sérialisation tolérées.
4. Exécuter les tests Node 20/22 et les tests navigateur.
5. Ne basculer le parcours qu'après parité démontrée et validation manuelle coach/joueur.
