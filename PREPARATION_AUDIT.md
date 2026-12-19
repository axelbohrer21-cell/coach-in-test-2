# Coach In — préparation du développement global

Date : 12 novembre 2026
Statut : cahier des charges validé ; préparation technique en cours ; aucune mise en production effectuée.

## Base retenue

Base de travail issue de `Coach_In_Evaluations_finalisees.zip` (version du 11 novembre 2026), qui contient l'application modulaire, les modules planning collectif, réservations, évaluations détaillées et progression. La version de production et la base Supabase ne sont pas modifiées par cette copie de travail.

## Contrôle initial

- 31 tests automatisés exécutés localement : 31 réussis, 0 échec.
- Le projet est en statut préproduction : migrations SQL non exécutées et tests RLS réels non réalisés.
- Ajout d'un script d'initialisation `supabase/001_initial_schema.sql` pour un projet Supabase neuf, car le paquet précédent ne contenait pas la création des tables de base.
- Ajout du guide `supabase/ORDRE_INSTALLATION.md` et d'un contrôle non destructif `supabase/005_preproduction_smoke_test.sql`.
- L'ordre d'installation documenté est désormais 001 → 002 → 003 → 004 → 005.
- Les rappels automatiques 24 h ne sont pas encore actifs : une fonction planifiée et son infrastructure restent à construire.
- Les horaires exacts des créneaux adultes ne sont pas codés, car ils doivent être confirmés bloc par bloc.

## Corrections de règles déjà apportées dans la copie de travail

- Adultes : lundi, mardi, jeudi et vendredi. Les quatre jours sont intégrés au moteur de calendrier, au compteur annuel, à l’affichage et au formulaire de création des créneaux.
- Enfants : mercredi 9 h 30–18 h et samedi 9 h 30–14 h 30.
- Saison : 14 septembre 2026 au 20 juin 2027 ; vacances Zone B exclues ; objectifs annuels 28 adultes / 30 enfants.
- Le planning reste autonome ; la synchronisation ADOC est abandonnée. La migration historique `004_adoc_schedule_alignment.sql` est exclue de ce paquet.
- Les horaires adultes ne sont pas inventés et restent à renseigner.

## Risques techniques prioritaires avant toute mise en production

### 1. Multi-coachs et confidentialité

Le modèle actuel utilise `coach_players`, mais plusieurs flux ne sont pas encore adaptés à un joueur suivi par plusieurs coachs :

- La fonction SQL `request_private_booking` choisit automatiquement le premier coach associé au joueur (`order by created_at limit 1`) au lieu de recevoir le coach explicitement choisi par le joueur.
- Les évaluations et séances individuelles sont principalement reliées au joueur ; elles doivent également identifier leur coach propriétaire pour isoler les suivis pédagogiques entre coachs.
- Les défis et réussites possèdent `coach_id`, mais certaines contraintes d'unicité actuelles sont globales au joueur et peuvent empêcher deux coachs d'avoir des suivis distincts.
- Les vues et politiques RLS existantes doivent être réexaminées avec deux coachs et un même joueur partagé.

**Décision d'architecture à appliquer :** rattacher chaque réservation, séance, évaluation, défi, réussite, notification et ressource privée à son coach propriétaire ; exiger le choix explicite du coach dans la réservation ; tester que chaque coach ne voit que ses propres données, même si le joueur est partagé.

### 2. Administrateur principal

Le rôle d'administrateur principal doit être distinct du rôle coach. Seul ce compte peut créer, suspendre et supprimer les comptes coach. Les autres coachs ne doivent pas pouvoir attribuer des rôles ni consulter les espaces des autres. Les opérations sensibles doivent être faites côté serveur, jamais uniquement dans l'interface.

### 3. Planning autonome

Il reste à développer les plages de disponibilité du coach, les conflits de terrain, les récurrences, les couleurs automatiques par joueur, les jours grisés, les annulations de cours collectifs qui libèrent le créneau et les rappels planifiés 24 h.

### 4. Catalogue et bibliothèque

Le catalogue de critères doit être importé intégralement depuis les formulations validées, sans fusion de doublons ni reformulation. La bibliothèque de cours particuliers doit être produite par thème et niveau ; les contenus illustrés doivent correspondre aux exercices décrits.

### 5. Données et sécurité

Avant toute migration : sauvegarde de la base, environnement de préproduction, revue SQL, vérification des politiques RLS et tests croisés coach A / coach B / joueur partagé / joueur non associé. Tester également la restauration des sauvegardes et les règles de conservation des fichiers.

## Décisions fonctionnelles ajoutées le 12 novembre 2026

- Adultes : vendredi confirmé et réintégré.
- Le joueur dispose d’une fiche d’identité unique et peut être associé à plusieurs coachs après acceptation d’une invitation.
- Décision actualisée le 16 novembre 2026 : les suivis pédagogiques sont séparés par coach. Chaque coach voit uniquement ses propres séances, bilans, notes privées, défis et réussites. Le joueur voit ses suivis à lui, avec le nom du coach auteur. Les plannings, bibliothèques, catalogues de critères et réglages restent propres à chaque coach.
- La migration corrective `006_separate_coach_followups.sql` remplace les anciennes politiques de suivi partagé et rend les défis/réussites uniques par couple joueur-coach.

## Ordre de développement

1. Modèle de données multi-coachs et rôle administrateur principal.
2. Politiques RLS et tests d'isolation.
3. Planning autonome et réservations multi-coachs.
4. Fiches joueurs, archivage, suppression et statistiques.
5. Évaluations, catalogue et moteur de progression.
6. Bibliothèque collective et particulière illustrée.
7. Messagerie et notifications, dont rappels 24 h.
8. Espace joueur, PDF, paramètres, sauvegardes et recette complète.

## État de la branche de développement — 16 novembre 2026

- Branche `feat/separate-coach-followups` créée depuis `main`.
- Migration `006_separate_coach_followups.sql` ajoutée au dépôt et appliquée au projet Supabase de test `Coach In test`.
- RLS vérifiée : les coachs sont limités à leurs propres séances, bilans, critères, défis et réussites ; les joueurs conservent la lecture de leur propre historique.
- Colonne `coach_private_notes` ajoutée à `training_sessions`; les vues joueur ne l'exposent pas.
- Chargement coach filtré par auteur ; parcours joueur enrichi avec le nom du coach pour les bilans et séances.
- Non réalisé à ce stade : recette réelle avec les deux comptes coach et le joueur, tests automatisés exécutés sur cette branche, administrateur principal, disponibilités complètes, récurrences, rappels planifiés et catalogue exhaustif.
- Aucun déploiement Vercel ni fusion vers `main` n'a été effectué.

## Avancement technique du 12 novembre 2026 — partage multi-coachs

- Ajout d'une migration de préproduction `supabase/004_shared_player_profiles.sql` : invitations, acceptation/refus, révocation, règles RLS du dossier partagé, vues joueur limitées et réservation avec `coach_id` explicite.
- Première interface : bouton « Partager » sur une fiche joueur, envoi d'invitation par e-mail, affichage des invitations reçues et boutons accepter/refuser.
- Réservation joueur : sélection explicite du coach parmi les coachs associés.
- Chargement coach : séances, évaluations, défis et réussites récupérés pour tous les joueurs liés, et non filtrés par le coach auteur.
- Contrôles locaux : 31 tests automatisés réussis ; vérifications de syntaxe JavaScript réussies.
- Non réalisé : exécution SQL, tests RLS réels, tests de bout en bout avec deux comptes coach, interface de révocation, affichage du nom de l'auteur sur chaque carte, déploiement.
- Attention : la migration suppose les tables et colonnes issues des scripts d'initialisation présents dans le dossier du projet. Elle doit être confrontée au schéma réel avant toute exécution. Ne pas la lancer sur la base de production.


## Avancement du 16 novembre 2026 — séparation et confidentialité des suivis

- Décision fonctionnelle appliquée : fiche joueur commune, suivis pédagogiques séparés par coach.
- Migration 006 appliquée au projet Supabase de test : RLS par auteur pour séances, bilans et critères ; défis et réussites indépendants par coach ; vues joueur avec auteur.
- Migration 007 appliquée : exécution anonyme du RPC de notification de nouveau bilan révoquée. Vérification SQL : `anon_can_notify = false`, `signed_in_can_notify = true`.
- Migration 008 appliquée : notes privées déplacées dans `coach_session_notes`, réservées au coach auteur ; vues joueur passées en `security_invoker=true`.
- Tests RLS exécutés sous les identités de Coach A, Coach B et Joueur A : Coach A voit les deux bilans existants ; Coach B ne voit aucun bilan de Coach A ; Joueur A voit ses deux bilans. Un insert d'une séance attribuée à Coach A par Coach B est rejeté par RLS.
- Le code de chargement, le moteur de progression et le parcours joueur sont mis à jour sur la branche `feat/separate-coach-followups`.
- Recette navigateur complète, tests automatiques du dépôt, administrateur principal, disponibilités/récurrences, rappels, messagerie, bibliothèque complète et import exhaustif des critères restent à réaliser.


## Avancement complémentaire du 16 novembre 2026

- Bibliothèque : formulaire d'ajout/modification des séances pédagogiques ajouté, avec format collectif/particulier, thème, sous-thème, niveau, mots-clés, objectif, matériel, mise en place, consignes, rotations, variantes, durée, terrain, semaine source et illustration HTTPS. Recherche étendue au contenu pédagogique.
- Planning : vue hebdomadaire horaire 8 h–22 h, navigation semaine, création d'une séance depuis un créneau, jours fériés, vacances Zone B et dimanches grisés ; le 8 mai reste disponible.
- Rappels : migration 009 appliquée ; job pg_cron toutes les 15 minutes vérifié ; notifications internes 24 h avant un cours accepté.
- Ces ajouts sont sur la branche de développement ; recette navigateur et déploiement non effectués.


## Revue des priorités moyennes — 10 décembre 2026

### Configuration production / test

- Le chargement de configuration de `src/config.js` utilise le endpoint runtime Vercel et ne bascule plus silencieusement vers Supabase test si la configuration de production échoue.
- Le repli vers les variables `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` est strictement limité au mode développement local explicite.
- Le test navigateur existant couvre le cas où le endpoint de configuration répond en erreur et vérifie que l'application ne démarre pas avec une autre base.

### Fonctions Supabase Edge

- Les trois fonctions communes sont présentes en production et en test : `send-web-push`, `manage-coaches`, `analyze-tennis-video`.
- En production, le contenu de ces trois fonctions correspond exactement aux fichiers versionnés dans `supabase/functions` sur `main`.
- Dans le projet de test, la logique des trois fonctions communes est identique ; les seules différences de contenu observées sont deux origines Vercel supplémentaires dans la liste CORS, spécifiques aux previews de test.
- Les trois fonctions communes exigent un JWT (`verify_jwt=true`) dans les deux environnements.
- `register-push-subscription` existe uniquement dans le projet de test et n'est pas présente dans le dépôt. Le client actuel utilise la RPC SQL `register_push_subscription` depuis `src/services/push.js`, pas cette Edge Function. Elle est conservée à ce stade : aucune suppression n'est effectuée sans vérification de ses éventuels consommateurs externes.
- Conclusion : pas de redéploiement nécessaire en production. La différence de versions numériques entre environnements ne correspond pas à une divergence de logique des trois fonctions communes ; elle reflète des déploiements distincts et les allowlists CORS locales.

### Tests navigateur et mobile

- Playwright est configuré pour Chromium desktop et WebKit avec profil iPhone.
- Les scénarios couvrent notamment l'authentification, les rôles coach/joueur, l'invitation coach, la largeur mobile, les demandes de réservation, les durées, les disponibilités et les jours bloqués.
- Les tests E2E substituent Supabase par un client simulé. Ils valident les parcours et les appels côté interface, mais ne remplacent pas une recette connectée aux vraies bases, aux vraies identités et aux politiques RLS.
- Le workflow `.github/workflows/coach-in-qa.yml` lance les E2E lors des pull requests vers `main`. Le dernier push de `main` a exécuté le workflow de tests de domaine (254 réussis) ; il n'a pas exécuté la campagne E2E.
- Une pull request de documentation est ouverte pour déclencher la campagne navigateur sans toucher aux données de production. Les résultats du run doivent être ajoutés après son achèvement.

### Vercel — projet secondaire coach-in-manager

- Le dernier build échoue car le projet demande le Root Directory `agent-manager`, qui n'existe pas dans le dépôt actuel.
- Le projet principal `coach-in-test-2` reste en état `READY`.
- Aucun changement de configuration n'est appliqué au projet secondaire : remplacer son Root Directory par `.` ferait construire une seconde copie de l'application principale, et non un agent-manager. Il faut d'abord réintroduire le dossier attendu ou confirmer que ce projet secondaire doit être abandonné.

### Protection de la branche main

- La lecture de la branche `main` indique explicitement `protected=false` et `required_status_checks.enforcement_level=off`, avec aucun contexte obligatoire.
- Aucun ruleset de dépôt n'est visible. La lecture détaillée de la protection classique renvoie HTTP 403 et l'intégration ne propose pas d'action d'écriture pour configurer cette protection.
- Conclusion : `main` n'est actuellement pas protégée et les tests CI ne sont pas imposés avant fusion. Cette correction de configuration reste bloquée par les droits disponibles ; aucun contournement n'est tenté.

### Périmètre et précautions

- La protection Supabase contre les mots de passe compromis est explicitement exclue de cette revue, conformément à la demande.
- Aucun déploiement Edge Function en production, aucune modification de données et aucune suppression de fonction n'ont été effectués pendant cette revue.
- Les relations coach-joueur, les suivis séparés, les plannings d'Axel et Margaux et les cours collectifs n'ont pas été modifiés.


### Contrôle complémentaire Supabase — sécurité et performance

- Les deux projets remontent cinq tables avec RLS activé et sans policies : `coach_referral_invites`, `coach_referral_links`, `coach_referrals`, `push_delivery_log` et `push_delivery_receipts`.
- La vérification SQL des privilèges confirme que ces tables ne sont accordées qu'à `postgres` et `service_role`. Aucun droit n'est accordé à `anon` ou `authenticated` ; l'alerte du linter est donc informative dans l'état actuel, et non une exposition client.
- Le conseiller performance signale 21 index inutilisés en production. Ils ne sont pas supprimés : leur usage peut être ponctuel ou saisonnier, et une suppression aveugle risquerait de dégrader les requêtes.
- Vercel ne remonte aucune erreur runtime sur l'application principale dans les dernières 24 heures.

### État du contrôle navigateur

- La pull request #110 déclenche la campagne QA complète. Les jobs de tests de domaine Node 20 et Node 22 sont réussis ; le job Playwright Chromium/WebKit iPhone est encore en cours au moment de cette mise à jour.
