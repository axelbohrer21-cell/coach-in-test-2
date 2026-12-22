# Coach In — standard d’ingénierie autonome et qualité

Date de référence : 19 décembre 2026  
Branche de préparation : `chore/autonomous-quality-foundation`  
Statut : fondations documentaires ; aucune modification de production ni migration de base de données.

## 1. Règle de livraison

Une mission n’est pas terminée lorsque le code est simplement modifié. Elle est terminée lorsque :

1. le besoin et les critères d’acceptation sont explicites ;
2. les changements sont réalisés dans une branche isolée ;
3. les tests adaptés ont été exécutés ;
4. les anomalies détectées ont été corrigées et les tests rejoués ;
5. les risques de régression et de sécurité ont été examinés ;
6. les preuves de test et les limites restantes sont consignées ;
7. le déploiement de production a reçu l’autorisation explicite d’Axel.

Ne jamais présenter un test non exécuté comme réussi. Distinguer systématiquement : modifié, testé, validé, déployé.

## 2. Invariants fonctionnels non négociables

- Les espaces, plannings, bibliothèques et suivis pédagogiques d’Axel (Coach A) et Margaux (Coach B) restent distincts.
- Les relations coach-joueur sont explicites et contrôlées. Ne pas réintroduire de rattachement global automatique.
- Un joueur partagé conserve une fiche d’identité commune, mais les suivis privés et notes de chaque coach restent isolés.
- Les cours collectifs bloquent les réservations incompatibles et leurs compteurs restent propres à chaque coach.
- Les règles de réservation existantes (créneaux de 30 minutes, délai minimal, conflits, vacances/jours fériés, indisponibilités et capacités terrains) ne doivent pas régresser.
- Aucune fonctionnalité existante ni donnée ne doit être supprimée ou réinitialisée sans autorisation explicite.
- Aucune migration Supabase ne doit être exécutée sur un environnement dont le rôle n’a pas été confirmé.

## 3. État de départ observé le 19 décembre 2026

### Dépôt et branches

- Dépôt : `axelbohrer21-cell/coach-in-test-2`.
- Branche principale : `main`.
- Le commit observé au moment de l’audit était `33f1d769ce22726ac14f5d00ca000886dc1111db`.
- La branche `main` n’avait pas de protection active ni de contrôles obligatoires configurés.

### Tests existants

- `npm test` exécute les tests Node du domaine.
- `npm run test:e2e` exécute Playwright.
- Playwright est configuré pour Chromium desktop et WebKit sur profil iPhone.
- Le workflow `automated-tests.yml` vérifie la syntaxe JavaScript et lance les tests de domaine sur les pushes `main` et les pull requests.
- Le workflow `coach-in-qa.yml` lance les tests de domaine sur Node 20 et 22 et les tests navigateur sur Chromium et WebKit iPhone pour les pull requests vers `main`.
- Le dernier run observé sur `main` était vert pour les tests de domaine et la syntaxe.
- Le dernier run QA observé sur une pull request était vert pour Node 20, Node 22 et le parcours navigateur.
- Les tests navigateur observés utilisent un client Supabase simulé. Ils vérifient les interactions UI, mais ne remplacent pas des tests RLS réels contre une base de test.
- Plusieurs workflows de tests se recouvrent. Toute consolidation doit d’abord préserver les contrôles existants et éviter les exécutions redondantes.

### Hébergement et déploiement

- Plusieurs projets Vercel sont reliés au dépôt : `coach-in-test-2`, `coach-in` et `coach-in-manager`.
- Le projet Vercel `coach-in-test-2` avait un dernier déploiement `READY` associé au commit audité.
- Le projet Vercel `coach-in-manager` avait un déploiement en échec. Le log indique que son Root Directory configuré, `agent-manager`, n’existe pas dans le dépôt.
- Des checks Cloudflare Pages et Cloudflare Workers apparaissent également sur le commit : Pages était vert, Workers était en échec.
- Cette pluralité de fournisseurs contredit l’objectif de conserver Vercel comme hébergeur unique. Ne pas modifier ni supprimer les intégrations avant d’avoir confirmé les domaines et le projet qui servent réellement l’application utilisée par les joueurs.

### Supabase

- Deux projets Supabase actifs ont été détectés.
- Le projet nommé `Coach In test` comptait 230 migrations appliquées au moment de l’audit.
- Le second projet, nommé `axelbohrer21-cell's Project`, comptait 195 migrations.
- Les historiques divergent : les deux bases ne doivent pas être considérées comme synchronisées.
- Les tables listées dans le schéma `public` avaient RLS activé. Cela ne prouve pas, à lui seul, que chaque politique est correcte.
- Le rôle exact du second projet et la correspondance entre domaines Vercel et projets Supabase doivent être confirmés avant toute opération de base de données.

## 4. Contrôles obligatoires par mission

### Avant modification

- Identifier les fichiers, modules, tables, RPC, politiques RLS et environnements concernés.
- Lire les règles fonctionnelles et les migrations existantes avant d’en créer de nouvelles.
- Définir les scénarios positifs, négatifs, limites et conflits.
- Identifier les données et utilisateurs pouvant être affectés.
- Prévoir un retour arrière si la modification touche des données ou de l’infrastructure.

### Pendant la modification

- Travailler dans une branche dédiée, jamais directement sur `main`.
- Faire des changements ciblés et réversibles.
- Ne jamais inclure de secret, clé privée ou jeton dans le dépôt, les logs ou les rapports.
- Ne jamais utiliser une base de production pour des tests destructifs.
- Conserver les contraintes de séparation Coach A / Coach B / joueur.

### Après modification

- Vérifier la syntaxe et lancer les tests de domaine.
- Lancer les tests E2E pertinents sur desktop et mobile.
- Pour toute évolution Supabase : vérifier les migrations, les privilèges, les politiques RLS, les vues, les RPC et les accès croisés Coach A / Coach B / joueur.
- Tester les cas de refus et les conflits, pas seulement le parcours nominal.
- Contrôler les logs de build et les erreurs runtime lorsque l’environnement le permet.
- Rejouer les tests après chaque correction.
- Documenter les tests non réalisables et pourquoi.

### Livraison et production

- Préparer une pull request et attendre les contrôles automatiques.
- Examiner le diff et le statut des checks.
- Présenter à Axel le résultat, les preuves, les risques et le plan de retour arrière.
- Ne jamais fusionner, promouvoir ou déployer en production sans son autorisation explicite.
- Un déploiement Preview n’est pas une preuve de fonctionnement en production.

## 5. Plan concret de mise en place

### Phase A — Gouvernance et garde-fous

- [x] Établir ce standard et les invariants fonctionnels.
- [ ] Confirmer les environnements Vercel et les domaines canoniques.
- [ ] Confirmer le rôle de chaque projet Supabase.
- [ ] Corriger ou désactiver, après autorisation, les intégrations de déploiement non souhaitées.
- [ ] Configurer la protection de `main` avec des contrôles obligatoires. La protection n’était pas active lors de l’audit.

### Phase B — Qualité continue

- [ ] Conserver un seul workflow de tests de domaine clairement nommé.
- [ ] Exécuter les tests E2E desktop et mobile sur chaque pull request.
- [ ] Ajouter les contrôles de dépendances et de sécurité sans exposer de secrets.
- [ ] Définir des seuils de réussite et des artefacts de preuve (traces, captures et rapports Playwright).
- [ ] Éviter les installations non reproductibles ; ajouter un lockfile et passer à une installation déterministe après validation de la chaîne de dépendances.

### Phase C — Sécurité et données

- [ ] Faire l’inventaire des politiques RLS, vues, fonctions/RPC, triggers et buckets.
- [ ] Écrire des tests d’intégration réels avec des identités dédiées : Coach A, Coach B, joueur partagé, joueur non associé et administrateur.
- [ ] Vérifier les accès croisés, l’isolation des notes privées et la propriété des réservations/séances.
- [ ] Vérifier la divergence de migrations entre les deux projets et établir une stratégie de convergence sans appliquer automatiquement les migrations.
- [ ] Vérifier la sauvegarde, la restauration et les procédures de rollback.

### Phase D — Exploitation et surveillance

- [ ] Surveiller les déploiements, erreurs runtime, erreurs d’authentification et échecs de notifications.
- [ ] Définir des alertes utiles et non bruyantes.
- [ ] Vérifier périodiquement la disponibilité des parcours critiques.
- [ ] Produire un rapport synthétique de santé technique et de dette priorisée.

### Phase E — Centre de commandement

- [ ] Suivre les missions, critères d’acceptation, branches, pull requests et résultats de tests.
- [ ] Afficher les environnements et leur statut sans confondre Preview et Production.
- [ ] Afficher les anomalies, risques, blocages et validations attendues.
- [ ] Ne jamais afficher « tout est vert » si une source n’a pas été contrôlée.

## 6. Format de compte rendu

Pour chaque mission, le compte rendu final doit contenir :

- **Demande et résultat attendu**
- **Fichiers / services modifiés**
- **Tests exécutés** avec leur résultat réel
- **Tests non exécutés** et raison
- **Anomalies corrigées**
- **Risques / régressions examinés**
- **État de la pull request**
- **État Preview**
- **Autorisation de production requise : oui/non**

## 7. Points bloquants connus au démarrage

1. La protection de `main` est inactive.
2. Les projets Vercel multiples et les checks Cloudflare créent une ambiguïté sur l’hébergement effectif.
3. Le projet Vercel `coach-in-manager` échoue car son Root Directory `agent-manager` est absent.
4. Les deux projets Supabase ont des historiques de migrations différents.
5. Les tests navigateur reposent sur un client Supabase simulé et ne suffisent pas à certifier les règles RLS réelles.

Ces points sont des constats d’audit, pas des changements déjà appliqués. Aucun déploiement de production, changement de configuration Vercel ou migration Supabase n’a été effectué dans le cadre de cette fondation.
