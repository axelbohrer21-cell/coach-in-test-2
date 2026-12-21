# Registre central de pilotage — Coach In

Dernière mise à jour : 21 décembre 2026

Ce fichier est la copie technique du registre de continuité. Le registre transversal de toutes les missions est conservé dans la Bibliothèque personnelle ChatGPT sous le nom « REGISTRE_CENTRAL_PILOTAGE.md ».

## Garde-fous

- Aucun déploiement en production sans demande explicite.
- Aucune modification de la base de production sans autorisation explicite.
- Préserver l'historique, les fonctionnalités validées, les liens coach-joueur et les suivis séparés.
- Ne pas écraser les plannings validés d'Axel et Margaux.
- Ne pas réintroduire Cloudflare ; privilégier les solutions gratuites.
- Tester, corriger et retester. Ne déclarer une action réussie qu'avec une preuve vérifiable.

## Références

- Dépôt : https://github.com/axelbohrer21-cell/coach-in-test-2
- Application : https://coach-in-test-2.vercel.app
- PR #226 : https://github.com/axelbohrer21-cell/coach-in-test-2/pull/226

## État connu au 21 décembre 2026

PR #226 sur l'analyse vidéo ciblée (limite 20 secondes et indicateurs définis par le coach) : dernier état connu ouvert, non fusionnée, fusion possible ; campagnes CI récentes vertes après correction de la validation temporelle déterministe. Aucun merge, déploiement ou changement de base de production n'était confirmé à cette date.

Cet état est un instantané historique, pas un état temps réel. Vérifier GitHub, Supabase et Vercel avant toute reprise ou affirmation actuelle.

## Format de mise à jour

Pour chaque évolution, consigner :
1. Date et objectif.
2. Décision validée / contrainte.
3. Fichiers et composants touchés.
4. Commit, PR ou exécution concernée.
5. Tests exécutés et résultats.
6. Éléments restant à faire ou blocages.
7. Autorisation utilisateur requise, le cas échéant.

Ne jamais convertir une hypothèse en décision validée. Conserver les décisions importantes dans l'historique.


## Continuité entre les discussions Coach In

Le registre commun de projet est également conservé dans la Bibliothèque personnelle ChatGPT :
`/CoachIn/REGISTRE_COMMUN_DISCUSSIONS_COACH_IN.md`.

Protocole obligatoire à chaque nouvelle discussion Coach In :
1. Consulter le registre commun du projet et le registre central transversal lorsqu'ils sont disponibles.
2. Reprendre les décisions et contraintes existantes sans demander à l'utilisateur de les répéter.
3. Vérifier les états actuels dans GitHub, Supabase et Vercel avant toute intervention.
4. Mettre à jour le registre commun après chaque jalon significatif, avec date, décision, action, preuve, tests, risques et prochaine étape.
5. Conserver ce fichier comme journal technique versionné ; ne pas y consigner de secrets, tokens ni données personnelles de joueurs.
6. Les changements de code peuvent être commités selon les autorisations du projet ; merge, déploiement production et modifications de données production restent soumis à autorisation explicite.

Le registre de la Bibliothèque personnelle est le point de reprise fonctionnel entre discussions ; ce fichier GitHub est la source de vérité technique versionnée. Ils se complètent mais ne se synchronisent pas automatiquement : toute mise à jour doit être reportée dans les deux emplacements lors d'un jalon pertinent.
