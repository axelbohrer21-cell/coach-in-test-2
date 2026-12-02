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


## Recette du cycle personnalisé de 10 séances
1. Ouvrir une fiche joueur ayant trois journées d'observation et une priorité fiable.
2. Vérifier que les dix étapes affichent chacune un objectif, une consigne coach et un critère de validation.
3. Depuis une étape, cliquer sur « Préparer cette séance » : l'objectif et la validation propres à cette étape doivent être préremplis dans le générateur.
4. Générer la séance et vérifier que l'objectif spécifique est repris dans le contenu et la validation.
5. Changer de joueur dans le générateur : les champs propres au cycle précédent doivent être masqués et désactivés.
6. Modifier le thème ou l'objectif : la génération doit respecter les choix manuels du coach.


## Recommandation et variété des exercices
1. Vérifier que les exercices proposés sont exclusivement issus de la bibliothèque de cours particuliers.
2. Sur un cycle disposant d'au moins sept exercices adaptés, vérifier qu'un même exercice n'est pas proposé deux fois dans les dix étapes.
3. Vérifier que les recommandations privilégient les exercices en lien avec l'étape : observation, stabilisation, variation, décision, enchaînement, transfert et bilan.
4. Si aucun exercice de bibliothèque ne correspond, vérifier que l'interface l'indique clairement et que « Préparer cette séance » génère une situation originale centrée sur l'objectif et le critère de l'étape.
5. Depuis une étape avec exercice recommandé, cliquer sur « Préparer cette séance » et vérifier que cet exercice est injecté dans la séance générée, sans effacer l'objectif ou la validation.
6. Refaire le test sur le même joueur depuis Axel puis Margaux : ni l'historique utilisé pour le classement, ni les défis, vidéos ou exercices recommandés ne doivent provenir de l'autre espace coach.
