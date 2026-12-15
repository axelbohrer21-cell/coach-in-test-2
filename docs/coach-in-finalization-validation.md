# Recette de finalisation Coach In — 2 décembre 2026

> **Avis de fraîcheur — 15 décembre 2026 :** ce document décrit une campagne historique de décembre 2026 et ne doit pas être utilisé comme état courant de la production. Un nouvel audit en lecture seule du 15/12/2026 a constaté une divergence des historiques de migrations et des écarts de schéma entre production et préproduction. Référence courante : [`docs/audit-phase-1-baseline-2026-12-15.md`](./audit-phase-1-baseline-2026-12-15.md). Ne pas appliquer les anciennes séquences de migration ni conclure à une convergence complète sur la base de ce document.


Cette branche de recette est basée sur la branche de travail de finalisation. Elle déclenche la campagne CI sur l'ensemble des changements intégrés.

## Contrôles de domaine et de base TEST déjà effectués

- Durées 60/90/120 minutes recalculées selon disponibilité, absences, occupation partagée et capacité connue.
- Départ sur demi-heure et délai minimum de 30 minutes.
- Jour férié de Pâques 2027 : 29 mars bloqué ; 5 avril ouvré ; 8 mai autorisé.
- Capacité 4 terrains : trois terrains connus occupés plus une réservation supplémentaire donne quatre ; capacité inconnue bloque.
- Même coach : deux demandes successives sont autorisées ; deux cours simultanés sur deux terrains sont refusés.
- Annulation : seuil de 24 heures calculé en temps réel Europe/Paris, avec test de changement d'heure.
- Les RPC de parrainage sont SECURITY INVOKER côté public et la logique privilégiée reste dans le schéma privé.

## Contrôles CI et navigateur à certifier

- Exécuter `npm test` et les tests Node du domaine.
- Construire le projet sur Vercel Preview.
- Vérifier le formulaire de réservation avec changement de coach/date/heure/terrain.
- Vérifier demande, acceptation, refus et annulation.
- Vérifier les comptes Axel, Margaux et joueur lié aux deux coachs, sans fuite de notes, évaluations ou compteurs.
- Vérifier les créneaux collectifs et le compteur de terrains.
- Vérifier le parcours mobile Safari.

## État de promotion après convergence

- Les migrations de capacité, de séries Coach B, de confidentialité des indisponibilités et de synchronisation des occupations ont été appliquées et vérifiées en PRODUCTION.
- Le schéma public TEST/PRODUCTION est maintenant identique : 447 colonnes, aucune différence de type, nullabilité ou valeur par défaut.
- Les Edge Functions vidéo et push sont déployées en PRODUCTION ; le code de l'analyse vidéo est identique à TEST.
- Le frontend PRODUCTION n'est pas encore mis à jour : la PR #65 reste ouverte en attente de la dernière campagne CI/Preview et de sa fusion.
- Ne pas exécuter un supabase db push global sans réparation préalable de l'historique de migrations, qui conserve des versions locales différentes entre TEST et PRODUCTION.
- La protection Auth contre les mots de passe compromis reste à activer dans Supabase Dashboard / Authentication / Security.
- La recette réelle caméra/vidéo sur iPhone Safari reste à effectuer ; les tests Chromium ne certifient pas ce parcours physique.

## Vérification du déploiement Preview protégé

- Vercel Preview est protégé par Vercel Authentication. Le test HTTP anonyme de GitHub Actions reçoit donc volontairement la page « Protected by Vercel Authentication » ; ce n'est pas une panne de l'application.
- Contrôle effectué via l'accès Vercel authentifié : la page d'accueil répond HTTP 200, le titre Coach In est servi, `src/app.js` répond HTTP 200 et `/api/config` pointe bien vers le projet Supabase TEST `whyylgiscrpqoahdzdkv.supabase.co`.
- La protection Vercel est conservée ; aucun bypass permanent ni désactivation de protection n'a été créé.


QA relancée après correction des quatre échecs de tests du premier passage : restauration de canPlayerCancel, attentes cohérentes pour les créneaux bloqués et test du délai de 30 minutes sur un départ à la demi-heure.


## Vérification des plannings TEST et des liens multi-coachs

- Coach A (Axel) : 18 séries actives, 680 cours collectifs planifiés et 680 lignes d'occupation partagée.
- Coach B (Margaux) : 8 séries actives, 247 cours collectifs planifiés, 2 annulés et 247 lignes d'occupation partagée.
- Les 123 lignes Coach A sans `series_id` sont exclusivement des stages enfants de vacances (Toussaint, Noël, hiver et printemps) ; elles sont ponctuelles et doivent rester hors des séries hebdomadaires. Elles ne sont pas des cours collectifs orphelins.
- Le compte joueur de recette est bien relié aux deux coachs, Axel et Margaux. Les liens coach-joueur n'ont pas été modifiés par les migrations de capacité.
- Ces contrôles sont des lectures de la base TEST ; ils ne remplacent pas la recette visuelle réelle sur les comptes personnels.


## Vérification de l'environnement PRODUCTION

- Le déploiement PRODUCTION actuel répond HTTP 200 sur la page d'accueil et sur `/api/config`.
- La configuration PRODUCTION pointe vers `https://hniguulywwoakfqfxgrh.supabase.co`, et non vers le projet TEST.
- Le déploiement Production actuellement actif est le commit de correction du calendrier Zone B/Pâques 2027 ; il ne contient pas les changements de capacité et de réservation de la PR #65.



## Résultats finaux de convergence PRODUCTION

- Schéma public : 447 colonnes en TEST et 447 en PRODUCTION, aucune différence de définition.
- Coach A : 18 séries, 680 collectifs ; Coach B : 8 séries, 249 occurrences (247 planifiées, 2 annulées). Les agrégats de planning Margaux sont identiques entre bases.
- Disponibilités hebdomadaires : 14 lignes identiques entre bases, dont le vendredi Margaux 08:00–22:00.
- Capacité partagée : mardi 19 h = 3 terrains occupés, 1 disponible, capacité connue ; mardi 17 h 30 = capacité inconnue, blocage conservateur.
- RLS : Axel 18 séries/680 collectifs et 0 série Margaux ; Margaux 8 séries/249 collectifs et 0 série Axel ; joueur lié aux deux = 935 occupations partagées, 0 série brute, 0 collectif brut, 3 bilans, 2 séances d'entraînement.
- Réservation croisée : demande Axel vendredi 4 décembre 10 h 30 puis demande Margaux même joueur/même heure refusée. Transaction annulée.
- Confidentialité indisponibilités : le joueur voit les deux coachs liés, pas le troisième coach non lié. Test transactionnel annulé.
- Migrations PRODUCTION : 20261202155809, 20261202155919, 20261202160030, 20261202160102, 20261202160429.
- Le dernier réglage de sécurité non automatisable est la protection Auth contre les mots de passe compromis. La recette iPhone Safari réelle reste à certifier ; les tests Playwright sont automatisés et ne remplacent pas cette validation physique.


## Validation vidéo et stockage complémentaire

- Les dix valeurs de frappe de l'interface sont acceptées en TEST et PRODUCTION ; les valeurs historiques sont conservées.
- Le droit UPDATE manquant sur `coach_video_analyses` est corrigé en PRODUCTION. Test RLS transactionnel : coach propriétaire peut créer/partager, autre coach ne peut pas lire, joueur voit uniquement le partage via la vue et Storage, pas la table brute.
- Le bucket privé `player-card-photos` et les politiques Storage sont identiques dans les deux bases. Le coach lié peut déposer, le joueur lit sa photo, un coach non lié est bloqué.
- Les 44 tables/vues publiques ont les mêmes privilèges `authenticated` en TEST et PRODUCTION.
- Le droit UPDATE sur `profiles` est rétabli en PRODUCTION ; les mutations directes des liens coach-joueur sont retirées et restent gérées par les fonctions contrôlées.
- `analyze-tennis-video` : code du dépôt = TEST v14 = PRODUCTION v7. Pas d'appel à une API d'IA externe dans l'Edge Function ; le traitement de pose est local au navigateur.
- WebKit iPhone emulé : 9 tests passés. La caméra réelle et l'import d'une vidéo réelle sur iPhone Safari restent à certifier physiquement.


### Garde des conflits après convergence

La migration `20261202162604_reconcile_private_booking_conflict_guards.sql` est appliquée en PRODUCTION. Séance d'entraînement annulée : réservation privée autorisée ; séance active d'un autre coach pour le même joueur : réservation refusée. Les deux tests ont été exécutés dans une transaction annulée.


### Dernière campagne sur HEAD 77e2077

- Node 20 : 191 tests réussis.
- Node 22 : 191 tests réussis.
- Playwright : 18 tests réussis, répartis en 9 Chromium et 9 WebKit iPhone emulé.
- Vercel Preview READY : https://coach-in-test-2-3v1yk1ho3-coaching-axel1.vercel.app
- Aucun runtime error Vercel sur les dernières 24 heures.
- Le check Cloudflare Pages a créé un aperçu externe de branche ; le check Workers échoue sur l'authentification. Aucun merge ni déploiement frontend PRODUCTION n'est effectué tant que cette intégration externe n'est pas désactivée.
