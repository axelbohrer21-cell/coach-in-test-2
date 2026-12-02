# Coach In — critères de validation du suivi de progression

## Tests automatisés
- Plusieurs bilans enregistrés le même jour ne comptent que comme une seule journée d'observation.
- Une réussite n'est débloquée qu'après trois journées d'observation distinctes avec le critère positif.
- Une priorité est calculée sur les trois dernières journées d'observation, sans surpondérer les bilans multiples d'une même journée.
- Les fenêtres de progression sont ordonnées de la plus récente à la plus ancienne.

## Recette coach
1. Ouvrir un joueur et créer plusieurs bilans le même jour : aucune réussite ni priorité ne doit être artificiellement accélérée.
2. Réaliser des bilans sur trois jours différents avec le même critère positif : la réussite doit apparaître une seule fois dans le suivi du coach.
3. Faire apparaître un critère « À améliorer » sur plusieurs des trois dernières journées : la même priorité doit être proposée dans la fiche joueur et dans la page Évaluations.
4. Créer un défi mesuré : le formulaire doit valider la priorité sur la même fenêtre de trois journées que celle affichée à l'écran.
5. Pour un défi automatique, enregistrer un nouveau bilan sans le critère ciblé : son absence peut compter comme amélioration, mais une seule fois par journée.
6. Pour un défi mesuré manuellement, enregistrer un bilan sans mesure du critère : la progression du défi ne doit pas être remise à zéro.

## Recette multi-coach
1. Associer le même joueur à Axel et Margaux.
2. Créer des bilans, réussites et défis depuis le compte Axel.
3. Vérifier que le compte Margaux ne voit ni ne modifie les données privées de suivi d'Axel.
4. Vérifier que le joueur retrouve les deux suivis, clairement attribués au bon coach, sans fusion des courbes ni des objectifs.

## Recette joueur
- Les courbes d'évolution restent séparées par coach.
- Chaque défi et chaque réussite affiche le coach qui l'a créé.
- Les notes privées du coach ne sont jamais exposées dans le parcours joueur.

## Environnement
- La migration `progression_observation_days` est appliquée au projet Supabase de test uniquement.
- La validation manuelle doit être effectuée sur le déploiement Vercel Preview, avec des comptes de test.
- Aucune mise en production avant réussite des tests automatisés, recette coach/joueur et contrôle des accès multi-coach.
