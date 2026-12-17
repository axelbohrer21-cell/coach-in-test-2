# Coach In — audit de l'autonomie administrable

Date : 17 décembre 2026  
Branche : `feat/coach-autonomous-settings-2026-12-17`  
Base : `main` — `9ec46c9c188ff3ccbf2454c75671948fdacc8af7`

## Périmètre et garde-fous

Audit du dépôt, de la navigation, des services, des migrations versionnées et du schéma Supabase de TEST uniquement. La migration de paramétrage décrite dans cette PR a ensuite été appliquée sur TEST ; aucun accès en écriture à Supabase PRODUCTION n'a été effectué. Comptes, données historiques, réservations et plannings validés restent intacts.

Les PR #212 et #213 sont toujours ouvertes et ne sont ni fusionnées ni modifiées dans le cadre de cet audit.

## Constat fonctionnel

| Domaine | Existant observé | Limite pour l'administration quotidienne |
|---|---|---|
| Compte coach | Profil chargé depuis `profiles`; Auth géré par Supabase | Pas d'entrée de navigation « Paramètres et gestion de mon compte » ; pas de formulaire coach dédié pour modifier les informations de profil |
| Préférences | `notification_preferences` et écran Notifications ; sauvegarde via `notificationService.savePreferences` | Pas de centre de préférences unifié ; les notifications transactionnelles critiques doivent rester protégées |
| Fuseau horaire | Table `coach_settings` présente en TEST | Table limitée à `coach_id`, `timezone`, `updated_at`; aucune ligne en TEST ; aucune migration correspondante trouvée dans le dossier de migrations versionné |
| Planning | Disponibilités hebdomadaires et indisponibilités chargées depuis Supabase ; services CRUD présents | Administration répartie dans le module Planning, pas centralisée dans un centre de gestion |
| Cours collectifs | Séries, séances, annulations et compteurs stockés par coach ; service de mise à jour de série présent | Les réglages sont dans les écrans métier ; il faut préserver l'édition ciblée d'une série et ne pas modifier les séries voisines |
| Réservations | Service de demandes et décisions via RPC PostgreSQL ; contrôles métier côté serveur | Les règles de sécurité et d'intégrité ne doivent pas devenir des préférences librement éditables |
| Bibliothèque | Bibliothèque, exercices, objectifs et favoris chargés par coach ; services de création/modification présents | Plusieurs valeurs par défaut et catalogues sont encore initialisés depuis le code |
| Bilans / critères / progression | Critères, évaluations, défis et réussites stockés dans Supabase et isolés par coach | L'administration est répartie entre les écrans pédagogiques ; les données historiques doivent rester immuables ou archivées |
| Interface | `src/app.js` ≈ 283 Ko ; `src/views/pages.js` ≈ 219 Ko | Forte centralisation : toute nouvelle fonctionnalité doit être ajoutée en modules dédiés plutôt que d'augmenter ces fichiers |

## Constat Supabase TEST

Projet consulté : `whyylgiscrpqoahdzdkv` (statut ACTIVE_HEALTHY).

- `coach_settings` existe et possède les colonnes `coach_id` (UUID, non nul), `timezone` (TEXT, défaut Europe/Paris) et `updated_at`.
- La table `coach_settings` a une politique RLS propriétaire : `coach_id = auth.uid()` et `private.is_coach()`.
- `coach_settings` contient actuellement 0 ligne.
- `notification_preferences` possède huit préférences booléennes et `updated_at`.
- Sa politique RLS limite chaque ligne à `user_id = auth.uid()`.
- `notification_preferences` contient actuellement 0 ligne.
- Le schéma de TEST contient donc déjà une amorce de paramétrage, mais l'origine de `coach_settings` n'est pas présente dans les migrations actuellement versionnées. Ne pas supposer que TEST et PRODUCTION ont exactement la même structure sans vérification indépendante.

## Comparaison PRODUCTION — lecture seule

Projet consulté en lecture seule : `hniguulywwoakfqfxgrh` (statut ACTIVE_HEALTHY). Aucune migration, écriture ni modification de données n'a été effectuée en PRODUCTION.

- Les colonnes de `coach_settings` et `notification_preferences` correspondent à celles observées en TEST.
- Les deux politiques propriétaires attendues sont présentes.
- `coach_settings` contient 0 ligne en PRODUCTION.
- `notification_preferences` contient 1 ligne en PRODUCTION.
- La migration ajoutée à cette PR est donc une mise en version idempotente du schéma existant, pas une demande de transformation de données. Elle n'a été appliquée que sur TEST.

## Navigation et persistance

- La navigation coach actuelle ne contient pas de page de paramètres.
- La page Notifications permet de modifier les préférences et appelle bien le service de sauvegarde.
- Le service de données charge déjà les disponibilités, indisponibilités, cours collectifs, séries, bibliothèque, exercices, objectifs, critères et préférences.
- Les services de disponibilité disposent déjà d'opérations de création, modification et suppression limitées au coach propriétaire.
- La présence d'une table ou d'un service ne prouve pas qu'un réglage est exposé dans une interface utilisable ni qu'il est correctement répercuté sur les autres écrans.

## Décisions d'architecture proposées

1. Créer une page dédiée « Paramètres et gestion de mon compte » dans un module de vue séparé.
2. Créer un service dédié aux paramètres du coach ; ne pas disperser les lectures/écritures dans les gestionnaires DOM.
3. Garder des colonnes typées et validées pour les préférences simples ; ne pas introduire un JSON générique capable de modifier les règles métier ou les droits.
4. Utiliser `profiles` pour les champs de profil autorisés et Supabase Auth pour les opérations d'authentification.
5. Réutiliser les services existants pour renvoyer vers la gestion du planning, des cours, des réservations, de la bibliothèque et des bilans, au lieu de créer une seconde implémentation.
6. Garder les règles de réservation, de sécurité, les identifiants de coach, les liens coach-joueur et les contraintes de calendrier protégés côté base.
7. Étendre le paramétrage par lots fonctionnels : compte/préférences, planning, collectifs, réservations, pédagogie. Chaque lot doit avoir des tests de persistance et d'isolation.
8. Avant toute migration supplémentaire, clarifier la provenance et la présence de `coach_settings` dans les deux environnements ; aucune synchronisation aveugle du registre de migrations.

## Migration de paramétrage — rapprochement du registre TEST

La migration a été appliquée sur TEST par l'outil Supabase le 17 décembre 2026. Le registre a attribué la version `20261217180326` et le nom `version_coach_settings_owner_preferences`. Le fichier de migration de la branche a été renommé en conséquence : `supabase/migrations/20261217180326_version_coach_settings_owner_preferences.sql`.

Aucun SQL n'a été rejoué lors de ce renommage. Le fichier et la version du registre TEST sont maintenant alignés. Le registre PRODUCTION n'a pas été modifié.

## Profil coach administrable — TEST

Le centre de paramètres inclut maintenant :
- Modification du prénom, du nom et de l'adresse HTTPS de la photo via le RPC `public.update_coach_profile`.
- Modification du téléphone, du titre professionnel et de la biographie dans `coach_settings`, avec limites de longueur validées côté base.
- L'e-mail et le mot de passe restent gérés exclusivement par Supabase Auth.
- Les rôles, droits administrateur, identifiants, relations coach-joueur et données pédagogiques ne sont pas modifiables par ces formulaires.

Le RPC de profil est `SECURITY DEFINER`, possède un `search_path` vide, vérifie l'identité authentifiée et exige `profiles.role = 'coach'`. Seul le rôle `authenticated` peut l'appeler ; `anon` et `service_role` ne disposent pas du droit EXECUTE. Un appel avec un compte joueur a été refusé. Un appel de test avec un compte coach a été exécuté dans une transaction puis annulé ; aucune modification de nom ou photo n'a été conservée.

Les migrations TEST sont alignées sur le registre :
- `20261217181753_secure_coach_profile_details`
- `20261217181846_update_coach_profile_securely`
- `20261217182019_update_coach_profile_securely` (contenu SQL strictement identique ; conservé pour correspondre à la seconde entrée du registre TEST, sans rejouer le SQL)
- `20261217182145_drop_unused_coach_profile_rpc`

La photo est actuellement configurée par une URL HTTPS ; le téléversement direct d'un fichier dans un espace de stockage privé reste à développer et tester.

## Points de preuve à obtenir pendant le développement

- La valeur sauvegardée est encore présente après navigation, actualisation et reconnexion.
- Un coach ne peut lire ou modifier les paramètres d'un autre coach, y compris par appel direct à l'API.
- Un compte joueur ne peut pas accéder au centre de paramètres coach.
- Les modifications de paramètres ne changent jamais les rôles, les liens coach-joueur ou les règles de réservation protégées.
- Les plannings validés d'Axel et Margaux sont conservés sans reconstruction ni normalisation.
- Les tests échoués sont reproduits, corrigés puis relancés avec la suite de non-régression.

## État de cette étape

Audit initial documenté. Premier lot livré dans la branche : centre de paramètres coach, fuseau horaire appliqué à l'affichage des dates, préférences de notifications, modification du prénom/nom/photo par URL HTTPS, téléphone, titre professionnel, biographie et opérations e-mail/mot de passe déléguées à Supabase Auth. Les migrations sont appliquées uniquement sur TEST. Les tests de domaine et de syntaxe passent sous Node 20 et 22. Sur le commit `bb1c59c`, Playwright a passé 34 tests navigateur (Chromium et WebKit iPhone). Un premier échec E2E sur une révision intermédiaire venait d'un décalage entre les identifiants de formulaires et les sélecteurs du test ; l'interface et le test ont été réalignés, puis la campagne suivante a passé 34 tests. Après l'ajout des formulaires de profil personnel/professionnel, la campagne Playwright a également passé 34 tests sur Chromium et WebKit iPhone (commit `a41c883`). Les tests Node 20 et 22 passent sur la tête de branche précédente ; une nouvelle campagne CI est déclenchée pour les derniers commits de documentation et d'alignement du registre. Des tests transactionnels sous le rôle `authenticated` confirment l'écriture propriétaire dans `coach_settings`, l'isolation entre deux coachs, la modification limitée des champs de profil et le refus d'un compte joueur. Les essais sont annulés ; aucune ligne de paramètres ni de préférences n'est laissée en base. Les prochains lots restent : téléversement photo privé, réglages pédagogiques avancés, gestion approfondie des collectifs et paramètres de réservation configurables dans les limites métier.


## Protection serveur des alertes de réservation — TEST

Une seconde migration a été appliquée uniquement sur Supabase TEST : `20261217181250_enforce_coach_booking_notification_preferences`.

- Un trigger BEFORE INSERT/UPDATE sur `notification_preferences` force à `true`, pour les comptes coach, `booking_requests`, `booking_decisions`, `booking_changes` et `reminders_24h`.
- Les quatre alertes restent donc actives même si un client tente une écriture directe avec `false`.
- La fonction de trigger est inaccessible directement aux rôles `anon`, `authenticated` et `service_role`.
- Vérification sous le rôle PostgreSQL `authenticated` avec l'identité d'un coach de TEST : une insertion réelle via RLS avec les quatre champs à `false` a été acceptée, mais la lecture administrateur a confirmé que les quatre valeurs étaient `true`. La ligne temporaire a ensuite été supprimée.
- La transaction a été annulée ; `coach_settings` et `notification_preferences` contiennent toujours zéro ligne.
- Aucune migration ni donnée n'a été modifiée en PRODUCTION.

Le fichier de migration de la branche est aligné sur la version réellement créée par Supabase : `supabase/migrations/20261217181250_enforce_coach_booking_notification_preferences.sql`.


## Champs professionnels du profil coach — migrations et contrôles TEST

Les migrations de cette série ont été appliquées uniquement sur Supabase TEST :

- `20261217181753_secure_coach_profile_details` ajoute `phone`, `professional_title` et `bio` à `public.coach_settings`, avec contraintes de longueur et politique de sécurité pour les données du profil.
- `20261217181846_update_coach_profile_securely` crée la RPC de modification du profil coach. La migration suivante `20261217182019_update_coach_profile_securely` répète la même définition ; les deux versions sont conservées car elles sont déjà inscrites dans l'historique TEST. `20261217182145_drop_unused_coach_profile_rpc` retire l'ancienne RPC devenue inutile.
- `20261217182745_add_coach_professional_profile_fields` formalise les commentaires de colonnes et répète l'ajout idempotent des trois champs. Elle est alignée sur la version réellement attribuée par Supabase TEST.
- La comparaison en lecture seule montre que PRODUCTION ne possède encore que `coach_id`, `timezone` et `updated_at`. Les migrations `20261217181753` et suivantes sont donc à appliquer dans l'ordre normal avant tout futur déploiement de cette version en production. Aucune n'a été appliquée en production.
- Vérification transactionnelle sous le rôle `authenticated` : le coach connecté peut insérer et relire ses propres coordonnées et sa présentation via la politique RLS. La transaction a été annulée ; aucune donnée de compte n'a été conservée.
- La RPC `update_coach_profile(text,text,text)` est SECURITY DEFINER avec `search_path` vide ; elle ne met à jour que la ligne du compte authentifié dont le rôle est coach. Exécution autorisée à `authenticated`, refusée à `anon` et à `public`.
- Un doublon de gestionnaire de formulaire pour le profil coach a été supprimé ; le nom affiché dans l'en-tête est désormais actualisé après sauvegarde.

Les changements de schéma sont additifs : aucune réservation, séance, évaluation, relation coach-joueur ni planning n'est modifié.
