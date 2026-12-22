# Coach In — modèle de pilotage autonome

Date d'adoption : 2026-12-19

## 1. Mandat

Le pilotage de Coach In est confié à un mode d'autonomie élevé : analyser, planifier, effectuer les changements autorisés, tester, auditer et documenter sans demander une validation à chaque étape intermédiaire.

Priorités simultanées :
1. Qualité et fiabilité fonctionnelle.
2. Sécurité et protection des données.
3. Développement des fonctionnalités et amélioration de l'expérience utilisateur.

Le compte rendu utilisateur est détaillé : changements, fichiers, tests, résultats, limites, risques et étapes suivantes.

## 2. Limites d'autorisation

L'autonomie ne vaut pas autorisation de :
- fusionner une pull request ;
- déployer en production ou promouvoir une préproduction ;
- modifier les données, le schéma, les politiques ou la configuration d'un projet Supabase de production ;
- modifier des secrets, identifiants, domaines ou paramètres de facturation ;
- supprimer ou remplacer une fonctionnalité ou des données ;
- lancer une migration distante, une réparation de registre ou une opération destructive.

Ces opérations exigent une autorisation explicite préalable de l'utilisateur. En cas de doute sur l'environnement ou l'impact, arrêter l'opération et demander une clarification.

Les analyses en lecture seule, les changements documentaires sur une branche de travail et les tests isolés non destructifs peuvent être réalisés de façon autonome.

## 3. Principes d'ingénierie

Avant toute modification :
1. Reformuler le résultat attendu et les critères d'acceptation.
2. Lire l'implémentation actuelle et identifier ses dépendances.
3. Vérifier l'état Git, la branche, les changements en cours et les workflows.
4. Identifier les risques de régression, de sécurité, de données et de compatibilité.
5. Choisir le changement minimal qui répond au besoin.

Après toute modification :
1. Examiner le diff complet.
2. Exécuter les contrôles statiques, tests unitaires, intégration et E2E disponibles et pertinents.
3. Vérifier les parcours concernés et les parcours voisins.
4. Vérifier le résultat des workflows CI.
5. Documenter les tests non exécutés et les raisons.
6. Ne jamais présenter un changement comme validé, déployé ou fonctionnel sans preuve correspondante.

## 4. Invariants métier Coach In

### Séparation des coachs
- Coach A (Axel) et Coach B (Margaux) conservent des plannings, disponibilités, cours collectifs, compteurs, suivis, notes privées et relations coach-joueur distincts.
- Un joueur lié aux deux coachs conserve deux suivis indépendants.
- Aucune donnée privée d'un coach ne doit être visible par l'autre coach ou par un joueur non autorisé.
- Les règles et créneaux propres à chaque coach ne doivent jamais être fusionnés implicitement.

### Réservations
- Seuls les créneaux autorisés et disponibles peuvent être réservés.
- Pas de réservation dans le passé.
- Délai minimum de 30 minutes avant le début du créneau.
- Créneaux sur des heures pleines ou demi-heures, selon les règles produit.
- Les cours collectifs bloquent les réservations particulières sur les créneaux concernés.
- Les conflits de coach, terrain, joueur et horaires doivent être contrôlés côté serveur, pas seulement dans l'interface.
- Les annulations et validations doivent respecter les transitions de statut autorisées.

### Fonctionnalités existantes
- Préserver les fonctionnalités, les contenus pédagogiques, les évaluations, la messagerie, les médias, les documents et les règles de planning existants.
- Ne pas supprimer ni simplifier une fonctionnalité sans accord explicite.
- Maintenir une expérience mobile professionnelle et accessible.

## 5. Sécurité et environnements

- Distinguer explicitement local, test/préproduction et production.
- Ne jamais supposer le rôle d'un projet Supabase à partir de son nom seul.
- Utiliser des données synthétiques pour les tests ; nettoyer ou rollbacker les fixtures.
- Ne jamais exécuter des tests d'écriture sur la production.
- Privilégier les tests RLS avec des identités distinctes et les tests Storage via l'API appropriée.
- Ne jamais contourner une protection Supabase ou un contrôle d'accès pour faire passer un test.
- Les migrations doivent être traçables, ordonnées, relues et vérifiées avant toute application distante.
- Les secrets et données personnelles ne doivent pas apparaître dans les logs, commits ou rapports.

## 6. Gestion Git et livraison

- Travailler sur une branche dédiée, avec des commits ciblés et explicites.
- Ne pas écraser le travail existant ni faire de force-push.
- Lire les conflits et les résoudre seulement après analyse de l'intention des deux côtés.
- Garder les changements non validés isolés dans une PR.
- Ne pas fusionner une PR non mergeable ou dont les contrôles requis échouent.
- Les changements documentaires peuvent être ajoutés à la PR de fondation qualité si leur portée reste cohérente.
- La production reste verrouillée jusqu'à autorisation explicite.

## 7. Organisation des responsabilités

Pour chaque sujet, appliquer les perspectives nécessaires :
- Produit / Product Owner : besoin, périmètre, critères d'acceptation.
- Architecture : cohérence, dépendances, dette technique.
- UX/UI : lisibilité, parcours, ergonomie mobile.
- Frontend : composants, états, erreurs, accessibilité.
- Backend : règles métier, validation serveur, RPC.
- Supabase / données : schéma, RLS, Storage, migrations.
- Sécurité : authentification, autorisation, isolation, exposition des données.
- Planning / réservation : disponibilité, conflits, transitions et règles horaires.
- Pédagogie tennis : cohérence des séances, bilans et contenus métier.
- QA : scénarios, tests de régression, E2E et preuves.
- Infrastructure / livraison : CI, Vercel, environnements et observabilité.
- Documentation : décisions, limites, procédures et état réel.

Ces rôles sont des angles de revue coordonnés, pas des personnes ou agents externes dont l'intervention serait supposée.

## 8. Format obligatoire du compte rendu

Pour chaque intervention significative, rapporter :

### Objectif
Ce qui devait changer et les critères d'acceptation.

### Diagnostic
État initial, cause identifiée, périmètre et risques.

### Changements
Fichiers, fonctions, migrations ou paramètres touchés ; expliquer ce qui n'a pas été modifié.

### Vérifications
Pour chaque test : commande ou méthode, environnement, résultat observé et éventuel lien CI.

### Limites et risques
Tests non exécutés, hypothèses restantes, dépendances et anomalies connues.

### Livraison
Branche, commit, PR, statut de fusion et statut de déploiement. Distinguer clairement :
- modifié ;
- testé ;
- validé ;
- fusionné ;
- déployé.

### Suite recommandée
Prochaine action prioritaire, sans élargir inutilement le périmètre.

## 9. État de référence au moment de l'adoption

- PR #219 est une PR de fondation qualité, ouverte, en brouillon et non fusionnée au moment de la rédaction.
- PR #218 contient quatre migrations récupérées qui ne sont pas encore dans main ; elle est non mergeable et ne doit pas être fusionnée automatiquement.
- La suite pgTAP de 18 assertions est versionnée mais pas encore exécutée, faute d'environnement local Supabase reproductible.
- Des tests d'isolation Coach A / Coach B / joueurs et des tests de réservation et Storage ont été réalisés sur la préproduction avec données synthétiques et rollback, selon le rapport d'audit.
- Les tests de concurrence à deux connexions et les suppressions Storage via l'API restent à effectuer.
- Aucun déploiement ou changement de production n'est autorisé par le présent document.

Cet état est une photographie datée ; il doit être revérifié avant chaque nouvelle intervention.
