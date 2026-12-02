# Plan de convergence Supabase TEST / PRODUCTION — 2 décembre 2026

## Décision de sécurité

Ne pas fusionner la branche de finalisation dans `main` et ne pas déployer le frontend complet tant que le schéma PRODUCTION n'est pas compatible. Ne pas lancer un `db push` global : les historiques de migrations des deux projets ont divergé et plusieurs migrations portent des noms équivalents avec des versions différentes. Les fichiers de migration ne doivent pas être rejoués uniquement sur la base de leur nom.

Aucune modification de schéma, de données ou de fonctions n'est appliquée à PRODUCTION dans cette campagne. Les migrations de capacité et de sécurité de cette campagne restent TEST uniquement.

## État comparé en lecture seule

- 39 tables publiques dans les deux projets.
- 447 colonnes en TEST contre 438 en PRODUCTION.
- 9 colonnes absentes en PRODUCTION :
  - `booking_requests.court_count`
  - `group_course_series.court_count`, `group_course_series.shared_activity_id`
  - `group_sessions.court_count`, `group_sessions.shared_activity_id`
  - `shared_court_occupancy.court_count`, `shared_court_occupancy.audience`, `shared_court_occupancy.shared_activity_id`
  - `training_sessions.court_count`
- 5 différences de nullabilité/défaut :
  - `evaluations.created_by` : NOT NULL en TEST, nullable en PRODUCTION
  - `evaluations.coach_private_notes` : nullable en TEST, NOT NULL avec défaut vide en PRODUCTION
  - `group_course_series.court_number` : nullable en TEST, NOT NULL en PRODUCTION
  - `profiles.email` : NOT NULL avec défaut vide en TEST, nullable sans défaut en PRODUCTION
  - `training_sessions.created_by` : NOT NULL en TEST, nullable en PRODUCTION
- Historique : 135 versions enregistrées en TEST contre 108 en PRODUCTION. Ce nombre ne représente pas un delta fonctionnel direct ; les deux historiques ont des migrations de compatibilité et des versions distinctes.
- Objets comparés : 44 fonctions publiques et 32 privées en TEST, contre 41 publiques et 23 privées en PRODUCTION ; 75 politiques RLS contre 71 ; 51 triggers contre 42.

## Données de planning PRODUCTION observées

- Coach A (Axel) : 18 séries, 680 cours collectifs planifiés.
- Coach B (Margaux) : 0 série, 215 cours collectifs planifiés et 2 annulés.
- Les 32 occurrences du mardi soir de Coach B sont encore enregistrées en un bloc 17 h 30–20 h 30.
- Les 32 occurrences du mardi soir de Coach A sont réparties sur trois lignes, terrains 1, 2 et 3, de 17 h 30 à 20 h 30.
- La migration de transformation prévue sépare le mardi de Coach B en 17 h 30–19 h et 19 h–20 h 30. Elle ajoute 32 occurrences et ne doit ni supprimer ni déplacer les autres séances.
- Huit séries Coach B doivent être créées et liées aux occurrences existantes. Chaque coach conserve ses propres séries et son propre compteur.
- Le bloc partagé du mardi 19 h–20 h 30 doit être dédupliqué : les trois lignes Coach A et la ligne Coach B représentent une seule activité partagée consommant trois terrains, et non six.
- La capacité des autres collectifs de Coach B reste inconnue tant qu'elle n'a pas été confirmée. Ne jamais remplir ces valeurs par supposition ; une capacité inconnue bloque les réservations qui la chevauchent.

## Séquence de convergence à préparer

1. Sauvegarder la base PRODUCTION et exporter les définitions actuelles des tables, fonctions, triggers, policies et privilèges.
2. Préparer une migration additive et idempotente pour les neuf colonnes manquantes, les contraintes de capacité, les fonctions de calcul de capacité et les triggers de synchronisation. Ne pas remplacer les fonctions existantes sans comparer leur définition et leurs droits.
3. Aligner les cinq nullabilités/défauts après contrôle des données. Contrôles en lecture seule effectués : aucun NULL actuellement dans `evaluations.created_by` (3 lignes), `training_sessions.created_by` (2 lignes) et `profiles.email` (4 lignes). Les contrôles devront être répétés juste avant toute migration.
4. Retirer uniquement le trigger de date redondant sur `booking_requests` en PRODUCTION après validation de la garde canonique. Conserver la garde générique nécessaire aux cours collectifs et séances d'entraînement.
5. Transformer les 32 blocs du mardi Coach B, créer les huit séries, rattacher les occurrences, et relier l'activité commune du mardi soir sans modifier les liens coach-joueur ni les compteurs individuels.
6. Rejouer les tests transactionnels de capacité quatre terrains, occupation inconnue, chevauchement entre coachs, chevauchement d'un même coach, dates Zone B, jours fériés, 8 mai et absences.
7. Comparer à nouveau le schéma, les fonctions, les triggers, les policies RLS et les privilèges TEST/PRODUCTION.
8. Déployer ensuite seulement le frontend Vercel sur `main`, après validation de la migration et recette des comptes Axel, Margaux et joueur lié aux deux coachs.

## Écarts sécurité encore visibles

- Les deux projets signalent la protection Supabase Auth contre les mots de passe compromis désactivée. Le réglage doit être activé dans le Dashboard Supabase, Authentication / Security.
- Quatre tables ont RLS activé sans policy (`coach_referral_invites`, `coach_referral_links`, `coach_referrals`, `push_delivery_log`). Le contrôle des privilèges a confirmé qu'aucun rôle `anon` ou `authenticated` ne possède SELECT ; ne pas ajouter de policy client par défaut.
- Les alertes de politiques permissives multiples concernent des lectures coach/joueur séparées. Ne pas les fusionner sans preuve que les mêmes restrictions de données sont conservées.
- Les index signalés comme inutilisés ne doivent pas être supprimés sans mesure de charge.

## Validation déjà acquise sur la branche QA

- 187 tests métier réussis sur Node 20 et 187 sur Node 22.
- Vérification syntaxique de tous les fichiers JavaScript réussie.
- 8 tests Playwright Chromium réussis : parcours non authentifié, invitation coach, identifiants invalides, échec de configuration sans fallback, navigation coach/joueur, appel RPC de réservation et refus d'une durée invalide.
- Ces tests E2E utilisent un client Supabase simulé. Ils ne certifient pas les politiques RLS réelles ni les notifications sur les comptes de production.
- Vercel Preview est READY sur le commit de QA ; le smoke test HTTP de la configuration TEST est en cours d'ajout à la campagne CI.


## Vérification de livraison — 2 décembre 2026, 16 h

- Branche QA : `dec2e5d99cf2ed440f6e06598d008f1c1bde2833`.
- Vercel Preview : READY, déploiement `dpl_2gjihzgBBRAUn8eR1ieaf7ivMQY2`, URL `https://coach-in-test-2-n72r1jc39-coaching-axel1.vercel.app`.
- Variables Vercel Preview : `VITE_SUPABASE_URL` et la clé publique sont bien configurées pour l'environnement Preview ; l'URL cible `whyylgiscrpqoahdzdkv.supabase.co` (TEST).
- Variables Vercel Production : `VITE_SUPABASE_URL` et la clé publique sont configurées pour Production ; l'URL cible `hniguulywwoakfqfxgrh.supabase.co` (PRODUCTION). Aucun mélange Preview/Production détecté.
- Production Vercel : READY sur `main`, commit `e4ccf76b390668c3524ddb302b3f5a8ba926e021`. Le garde SQL de production a aussi été vérifié en lecture seule : 29 mars 2027 bloqué, 5 avril ouvré, 8 mai autorisé.
- CI sur la branche QA : 187 tests métier réussis sous Node 20 et 187 sous Node 22 ; vérification syntaxique et 8 scénarios Playwright Chromium réussis.
- Les tests E2E utilisent un client Supabase simulé ; ils ne remplacent pas une recette RLS réelle avec les comptes Axel, Margaux et joueur.
- L'intégration Cloudflare est encore attachée au dépôt et publie des statuts GitHub (Pages/Workers). Elle n'est pas la plateforme de livraison retenue ; Vercel reste la plateforme de référence. Le retrait de l'intégration Cloudflare nécessite l'accès au compte Cloudflare, non disponible dans cette session.
- La protection Supabase contre les mots de passe compromis reste désactivée sur TEST et PRODUCTION. Aucun outil disponible dans cette session ne permet de changer ce paramètre Auth ; il reste à activer dans Supabase Dashboard > Authentication > Security.
- Les différences de schéma et d'historique listées plus haut restent le verrou avant migration de convergence et fusion de la branche.
