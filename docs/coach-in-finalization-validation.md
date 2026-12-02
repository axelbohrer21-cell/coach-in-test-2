# Recette de finalisation Coach In — 2 décembre 2026

## Contrôles effectués

- Syntaxe JavaScript des fichiers modifiés (app, services, pages, domaines, tests et scripts) vérifiée par compilation statique.
- Vercel Preview du commit de finalisation : READY, avec variables Preview dirigées vers Supabase TEST.
- Réservations TEST : demandes successives acceptées ; chevauchement d'un même coach refusé même sur deux terrains ; capacité connue de trois terrains + une réservation autorisée ; capacité inconnue bloquante.
- Dates TEST : 29 mars 2027 bloqué (lundi de Pâques), 5 avril ouvré, 6 mai bloqué, 8 mai autorisé.
- Annulation : seuil de 24 heures en temps réel Europe/Paris, avec test du passage à l'heure d'été.
- Notifications push : appel serveur authentifié par secret Vault ; le trigger n'envoie plus que la table et l'identifiant de notification. Test de bout en bout réalisé en TEST et en production avec un compte sans abonnement push ; statut final no_subscriptions, aucun push réel envoyé.
- Sécurité : RPC publiques de parrainage en SECURITY INVOKER, logique privilégiée dans private ; advisor sans fonction SECURITY DEFINER exposée aux rôles anon/authenticated.

## Points non certifiés automatiquement

- GitHub Actions n'a renvoyé aucun workflow run pour les commits créés par l'intégration ; aucun résultat CI n'est revendiqué.
- Les tests navigateur complets avec comptes réels Axel, Margaux et joueur, ainsi que la recette iPhone Safari avec une vraie vidéo, ne sont pas exécutables depuis les outils disponibles.
- Le code de capacité 4 terrains et les nouveaux parcours de réservation restent sur la branche de travail ; la base TEST et la base Production ont des historiques de migration divergents et des différences de schéma.
- Les colonnes manquantes en production et les différences de nullabilité doivent être réconciliées dans une migration de convergence avant de déployer le frontend complet.
- La protection Auth contre les mots de passe compromis reste désactivée ; elle doit être activée dans le Dashboard Supabase (réglage non exposé par le connecteur).

## Production déjà sécurisée indépendamment du frontend

- Edge Function send-web-push mise à jour en production avec le même code que TEST.
- Secrets d'URL, clé anon et secret interne stockés dans Supabase Vault par environnement.
- Trigger push mis à jour pour envoyer uniquement l'identifiant de notification et le secret interne.
- RPC de vérification du secret accessible uniquement à service_role.
- RPC de parrainage durcies en production.

## Compléments de sécurité réservation — 2 décembre 2026

- La RPC `get_player_other_coach_occupancy` est maintenant disponible en TEST et PRODUCTION. Elle expose uniquement date, heure, numéro de terrain et statut des occupations des coachs non liés ; aucun identifiant de coach ou de joueur n'est retourné.
- Le planning joueur et le formulaire de réservation consomment cette RPC. Les durées et terrains sont recalculés à chaque changement de coach, date, heure ou terrain.
- Une occupation avec un numéro de terrain bloque ce terrain précis. Un cours collectif sans numéro mais avec un `court_count` connu est traité par le compteur global de capacité et le `shared_activity_id` : si trois terrains sur quatre sont occupés, le quatrième reste disponible. Si le nombre de terrains est inconnu, la capacité est inconnue et le créneau est bloqué. La RPC des autres coachs renvoie `court_count` et `source_kind` sans exposer d'identité.
- Le contrôle serveur TEST a été corrigé pour bloquer aussi les occupations sans numéro de terrain lors de la demande et de l'acceptation. Les fonctions PRODUCTION avaient déjà ce garde-fou.
- Les règles serveur ont été activées en PRODUCTION : départs à :00/:30, annulation avec calcul Europe/Paris à 24 heures, dimanches/vacances Zone B/jours fériés bloqués, exception du 8 mai conservée, absences ponctuelles du coach bloquantes.
- Tests transactionnels PRODUCTION réussis : dimanche refusé, lundi de Pâques 29 mars 2027 refusé, 8 mai accepté, départ à 10:15 refusé, absence du coach bloquante, annulation à moins de 24 h refusée et annulation au-delà de 24 h acceptée. Toutes les lignes de test ont été rollbackées.

## Advisor Supabase — éléments non bloquants

- Aucun avertissement SECURITY DEFINER exposé à `anon` ou `authenticated` après les corrections push et parrainage.
- Les quatre tables internes `coach_referral_invites`, `coach_referral_links`, `coach_referrals` et `push_delivery_log` ont RLS activé sans policy directe ; c'est volontaire, l'accès passe par les RPC/Edge Functions autorisées.
- Les advisors PERFORMANCE signalent plusieurs policies SELECT permissives sur les mêmes tables (9 en TEST, 7 en PRODUCTION) et des index non encore utilisés. Les policies restent séparées par rôle et relation coach/joueur ; aucune consolidation ni suppression d'index n'a été faite sans preuve qu'elle préserve exactement les règles d'accès.

## Correction du déclencheur historique des vacances

Un ancien déclencheur PRODUCTION continuait d'utiliser une fonction de calendrier qui incluait les jours de reprise scolaire et le 5 avril 2027. Les fonctions `is_zone_b_school_holiday`, `is_private_lesson_date_allowed` et `guard_coach_in_schedule_dates` ont été synchronisées en TEST et PRODUCTION par la migration `20261202200000_sync_zone_b_school_holiday_rules.sql`.

Tests PRODUCTION rollbackés : jours de reprise autorisés, dernier jour des vacances bloqué, 5 avril autorisé, lundi de Pâques 29 mars bloqué ; cours collectif adulte du 5 avril accepté et du 29 mars refusé.
