# Rapport vidéo local — extraction de compatibilité

- Module ajouté : `src/domain/video-report.js`.
- La fonction `buildLocalReport()` est extraite de la fonction Edge historique sans modification intentionnelle de sa logique métier.
- Le module ne dépend ni du DOM, ni de Supabase, ni de Deno. Il peut être exécuté dans le navigateur.
- Les helpers de nettoyage et de validation numérique sont locaux au module.
- Tests ajoutés : contrat de sortie, niveau de confiance, qualité de capture, exercice associé au critère, absence de correction sans preuve suffisante et bornage des métadonnées.

## Important
Cette extraction ne bascule pas encore l'application vers la construction locale du rapport. `src/app.js` continue d'appeler `analyze-tennis-video`. La fonction Edge n'est pas modifiée et reste la référence historique jusqu'à comparaison automatisée sur des fixtures réelles.

## Validation attendue
1. Exécuter `npm test`.
2. Construire des fixtures issues de rapports historiques anonymisés.
3. Comparer les sorties Edge et locales structurellement.
4. Seulement après parité démontrée, modifier le parcours de sauvegarde.
