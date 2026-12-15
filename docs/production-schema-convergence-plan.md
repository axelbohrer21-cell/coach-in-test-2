# Plan de convergence Supabase TEST / PRODUCTION — 2 décembre 2026

> **Avis de fraîcheur — 15 décembre 2026 :** ce document décrit une campagne historique de décembre 2026 et ne doit pas être utilisé comme état courant de la production. Un nouvel audit en lecture seule du 15/12/2026 a constaté une divergence des historiques de migrations et des écarts de schéma entre production et préproduction. Référence courante : [`docs/audit-phase-1-baseline-2026-12-15.md`](./audit-phase-1-baseline-2026-12-15.md). Ne pas appliquer les anciennes séquences de migration ni conclure à une convergence complète sur la base de ce document.


## Décision de sécurité

Ne pas fusionner la branche de finalisation dans `main` et ne pas déployer le frontend complet tant que le schéma PRODUCTION n'est pas compatible. Ne pas lancer un `db push` global : les historiques de migrations des deux projets ont divergé et plusieurs migrations portent des noms équivalents avec des versions différentes. Les fichiers de migration ne doivent pas être rejoués uniquement sur la base de leur nom.

Cinq migrations additives et ciblées ont été appliquées à TEST et PRODUCTION : accès au profil des participants d'une invitation en attente, durcissement du webhook push, garde serveur contre les cours particuliers simultanés d'un même coach sur plusieurs terrains, retrait d'un ancien trigger de date redondant qui bloquait certaines annulations et blocage des rendez-vous simultanés pour un même joueur entre coachs. Aucune migration de capacité multi-terrains complète, aucun backfill de planning et aucun déploiement du frontend de finalisation n'ont été appliqués à PRODUCTION.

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
- Historique après les migrations ciblées : 140 versions enregistrées en TEST contre 113 en PRODUCTION. Ce nombre ne représente pas un delta fonctionnel direct ; les deux historiques ont des migrations de compatibilité et des versions distinctes.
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
4. Fait : retirer le trigger de date redondant `guard_booking_request_dates` sur `booking_requests` dans les deux environnements. Conserver `guard_coach_in_schedule_dates()` pour les tables de cours collectifs et séances d'entraînement.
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


## Inventaire approfondi des objets SQL — comparaison TEST / PRODUCTION

Comparaison en lecture seule effectuée le 2 décembre 2026 après les dernières migrations TEST.

### Fonctions PostgreSQL

- 75 fonctions dans les schémas `public` et `private` en TEST, 65 en PRODUCTION.
- 12 fonctions existent uniquement en TEST :
  - capacité et occupation partagée : `get_club_court_capacity` (public/private), `max_club_court_occupancy` (deux signatures), `guard_group_shared_court_capacity`, `guard_training_shared_court_capacity`, `clear_group_course_court_assignment` ;
  - réservation joueur : `get_private_booking_suggestions` ;
  - notifications/push : `notify_player_new_evaluation`, `register_push_subscription` (public/private) ;
  - rôle : `prevent_profile_role_change`.
- 2 fonctions existent uniquement en PRODUCTION : `link_player_to_coach_after_booking_acceptance` et `protect_profile_role`. Ne pas les supprimer : leur comportement doit être comparé aux remplaçants TEST avant toute convergence.
- 34 fonctions présentes des deux côtés ont des définitions différentes. Les différences touchent notamment les RPC de réservation, les fonctions de disponibilité inter-coachs, les helpers de rôles/RLS, les synchronisations d'occupations, les notifications et les invitations. Une mise à jour en bloc des fonctions est exclue.

### Triggers

- 26 triggers applicatifs en TEST contre 24 en PRODUCTION.
- TEST uniquement : `group_course_series_no_court_assignment`, `guard_group_shared_court_capacity`, `guard_training_shared_court_capacity`, `profiles_role_immutable`.
- PRODUCTION uniquement : `link_player_to_coach_after_booking_acceptance_trigger`, `protect_profile_role_trigger`.
- La garde canonique `booking_requests_date_availability_guard` a été testée en PRODUCTION : elle bloque les dimanches, vacances Zone B, jours fériés (29 mars 2027 inclus) et absences coach ; 29 mars bloqué, 5 avril ouvré, 8 mai autorisé. Le trigger générique redondant sur `booking_requests` a été retiré ; la garde générique reste attachée aux autres tables nécessaires.

### Politiques RLS

- 75 politiques publiques en TEST contre 72 en PRODUCTION.
- Après la migration ciblée `allow_invited_coach_to_read_invitation_profiles`, les politiques sont : 75 en TEST et 72 en PRODUCTION.
- La politique `profiles_select_invitation_participant` existe maintenant dans les deux environnements, avec la même condition : un coach invité peut lire les profils du joueur et du coach invitant uniquement pendant une invitation en attente.
- Les trois politiques supplémentaires en TEST (`evaluations_player_select`, `training_sessions_player_select`, `profiles_select_self`) sont redondantes avec les politiques combinées présentes des deux côtés (`evaluations_coach_or_player_select`, `training_sessions_coach_or_player_select`, `profiles_select_self_or_linked_player`). Les tests RLS authentifiés confirment l'accès aux propres données du joueur et l'isolation des coachs.
- Aucun écart fonctionnel de politique RLS n'a été identifié dans les lectures contrôlées ; les trois politiques supplémentaires TEST peuvent être nettoyées dans une migration distincte, après vérification de leur absence de dépendances.

### Conclusion technique

La convergence ne consiste pas à ajouter seulement neuf colonnes. Elle doit également réconcilier les RPC de réservation, les helpers d'accès, les synchronisations d'occupation et les triggers, tout en conservant les deux fonctions et les triggers spécifiques PRODUCTION qui assurent le lien joueur-coach et la protection des rôles. Trois politiques supplémentaires présentes uniquement en TEST sont redondantes ; elles peuvent être nettoyées séparément après vérification. Chaque objet doit être comparé individuellement et testé avec les rôles coach/joueur avant migration PRODUCTION.


## Vérification RLS sous rôle authentifié — lecture seule, transaction annulée

Des requêtes SQL ont été exécutées avec `SET LOCAL ROLE authenticated` et un `auth.uid()` correspondant à chacun des trois comptes de recette, puis annulées par `ROLLBACK`.

### Supabase TEST

- Axel : 18 séries, 680 cours collectifs, 683 occupations partagées, 2 évaluations visibles.
- Margaux : 8 séries, 249 cours collectifs (247 actifs + 2 annulés), 247 occupations partagées, aucune évaluation visible.
- Joueur lié aux deux coachs : 930 occupations partagées (683 + 247), 2 évaluations propres ; aucune série ni ligne brute de cours collectifs exposée directement.

### Supabase PRODUCTION

- Axel : 18 séries, 680 cours collectifs, 688 occupations partagées, 3 évaluations et 2 séances d'entraînement visibles.
- Margaux : aucune série, 217 lignes de cours collectifs (215 actives + 2 annulées), 215 occupations partagées, aucune évaluation visible.
- Joueur lié aux deux coachs : 903 occupations partagées (688 + 215), 3 évaluations et 2 séances d'entraînement propres ; aucune série ni ligne brute de cours collectifs exposée directement.

Ces résultats confirment la séparation des lignes coach et l'agrégation des occupations des deux coachs pour le joueur dans les deux environnements. Ils ne remplacent pas la recette des invitations, notifications et écrans avec de vraies sessions navigateur. Ils confirment aussi que la production ne possède pas encore les huit séries Margaux et les 32 occurrences supplémentaires présentes en TEST.


## Vérification des disponibilités hebdomadaires — aucune correction nécessaire

Comparaison directe des lignes actives de `coach_weekly_availability` en TEST et PRODUCTION : elles sont identiques pour Axel et Margaux. Les créneaux confirmés restent inchangés :

- Axel : lundi 08:00–16:00 ; mardi 08:00–17:30 ; mercredi 09:30–12:30 ; jeudi et vendredi 08:00–16:30 ; samedi 08:00–09:30 et 14:30–16:30.
- Margaux : lundi 18:00–21:00 ; mardi 12:15–13:45 et 17:30–20:30 ; mercredi 09:30–19:30 ; jeudi 18:00–19:30 ; vendredi 08:00–22:00 ; samedi 09:30–13:30.

Aucune modification de `coach_weekly_availability` n'est requise. La différence de données Margaux porte sur la structuration des 32 occurrences du mardi soir et sur les huit séries annuelles, pas sur les heures de disponibilité hebdomadaires.


## Notifications push et échéance des clés API

- Le webhook `send-web-push` est actif en TEST (version 5) et PRODUCTION (version 3), avec le même hash de code et `verify_jwt=true`.
- Les triggers `coach_notifications_push_insert` et `player_notifications_push_insert` appellent `enqueue_coach_in_push`. Les fonctions `enqueue_coach_in_push` et `verify_push_webhook_secret` existent dans les deux bases ; l'ACL de vérification est limitée à `service_role`.
- Les trois secrets Vault attendus (`coach_in_supabase_url`, `coach_in_anon_key`, `coach_in_push_secret`) sont présents dans les deux environnements.
- La migration canonique `20261202160100_secure_push_delivery_webhook.sql` est appliquée dans les deux environnements. Elle réaffirme les fonctions de vérification du secret Vault et d'envoi du webhook avec les ACL `service_role`.
- La migration `20261202170000_guard_coach_cross_court_booking_overlap.sql` est également appliquée dans les deux environnements. Le trigger `booking_requests_coach_overlap_guard` sérialise les demandes par date, bloque les cours particuliers qui se chevauchent pour un même coach même si le terrain diffère, et recontrôle les occupations collectives.
- Les projets disposent déjà de clés Supabase modernes `sb_publishable`. Vercel Preview/Production et les Edge Functions utilisent encore les clés JWT historiques `anon`/`service_role`. La documentation Supabase indique la fin de prise en charge des clés historiques à la fin de 2026. Prévoir une migration dédiée avant le 31 décembre : Vercel, secrets Vault, Edge Functions et en-têtes `pg_net` devront être migrés ensemble. Aucune rotation de clé n'a été faite dans cette campagne pour éviter une régression d'authentification sans recette navigateur réelle.


### Mise à jour des migrations de sécurité — 2 décembre, 16 h

- La politique d'accès aux profils d'invitation est présente dans TEST (version `20261202153305`) et PRODUCTION (version `20261202153329`).
- Le durcissement du webhook push est présent dans TEST (version `20261202153726`) et PRODUCTION (version `20261202153728`). Les fonctions, triggers, ACL et trois secrets Vault attendus ont été contrôlés dans les deux projets. Le code source GitHub de `send-web-push/index.ts` correspond exactement au code actif dans les deux Edge Functions (TEST v5, PRODUCTION v3 ; même hash ; `verify_jwt=true`).
- Les fichiers de migration canoniques sont conservés dans la branche avec des versions distinctes : `20261202160000_allow_invited_coach_to_read_invitation_profiles.sql` et `20261202160100_secure_push_delivery_webhook.sql`. Les migrations sont idempotentes ; elles permettent de rejouer proprement les définitions dans un environnement reconstruit.


### Campagne de validation finale — commit `8bc329d0`

- GitHub Actions : `Coach In QA campaign`, `Coach In tests` et `Coach In automated tests` SUCCESS.
- Tests Node : 187/187 sous Node 20 et 187/187 sous Node 22.
- Playwright Chromium : 8/8 tests réussis.
- Vercel Preview du commit `8bc329d0d6d52d4218c0d39e95187c8b86424159` : READY, URL `https://coach-in-test-2-iwi721bda-coaching-axel1.vercel.app`.
- Historique push : 14 livraisons `sent` en PRODUCTION et 4 entrées `no_subscriptions` en TEST. Aucun envoi de test artificiel n'a été déclenché vers un utilisateur réel.
- La migration des clés JWT historiques vers les clés modernes `sb_publishable` / `sb_secret` reste planifiée avant le 31 décembre 2026 ; aucune rotation partielle n'a été faite.
- La PR #65 reste ouverte et non fusionnée. Le frontend de finalisation et les migrations multi-terrains restent bloqués hors production tant que les fonctions, triggers et colonnes divergents ne sont pas réconciliés.


## Précision sur l'historique des migrations

Le nombre de versions (137 TEST / 110 PRODUCTION) ne représente pas un simple écart de 27 migrations à rejouer. Les deux projets ont été initialisés et corrigés avec des versions et des noms différents : plusieurs changements équivalents existent sous des horodatages distincts, et certaines migrations TEST sont explicitement préproduction tandis que PRODUCTION possède ses propres variantes `prod_compat`. Les historiques ont donc une correspondance partielle, pas une relation strictement ordonnée. Ne jamais lancer un `db push` global ni rejouer toutes les migrations TEST sur PRODUCTION. La convergence doit être faite à partir des définitions SQL et des données réelles, objet par objet, avec migrations idempotentes ciblées.


### Garde anti-chevauchement multi-terrains — 2 décembre 2026

- Tests transactionnels en TEST et PRODUCTION : une demande à 10 h sur le terrain 1 est acceptée ; une seconde demande simultanée du même coach à 10 h sur le terrain 2 est refusée ; une demande à 11 h sur le terrain 2 reste acceptée.
- Test PRODUCTION supplémentaire : une occupation collective d'un autre coach sans terrain affecté bloque une réservation privée par sécurité, car la capacité n'est pas encore connue dans le schéma PRODUCTION.
- Les transactions de test ont été annulées ; aucune réservation ou occupation de recette n'est conservée.
- En TEST, le trigger s'appuie sur le calcul de capacité quatre terrains existant. En PRODUCTION, il utilise le contrôle conservateur des terrains affectés et bloque les occupations non affectées. Il ne remplace pas la migration complète de capacité partagée.
- Commit final contrôlé : `c5d1326eb2db1c3b2afcd2c12f70dd7693f71227`. GitHub Actions : trois workflows SUCCESS ; 187 tests Node réussis sur Node 20 et 22 ; 8 tests Playwright réussis. Vercel Preview : READY.


### Vérification transactionnelle des dates et indisponibilités PRODUCTION

- Le 29 mars 2027 (lundi de Pâques) est refusé par les gardes SQL de réservation.
- Le 5 avril 2027 est accepté ; le 8 mai 2027 est accepté conformément à l'exception demandée.
- Une indisponibilité coach temporaire du 18 décembre 2026, 07:00–08:00, bloque bien une demande qui chevauche cet intervalle.
- Ces essais ont été exécutés dans des transactions annulées ; aucune indisponibilité ou réservation de recette n'a été conservée.


### Correction d'un blocage d'annulation en PRODUCTION

- Le trigger historique `guard_booking_request_dates` répétait le contrôle des jours fériés pour tous les statuts, y compris `cancelled`. Il pouvait donc empêcher une mise à jour d'annulation d'une réservation historique tombant un jour devenu interdit.
- Ce trigger redondant a été retiré de `booking_requests` dans les deux environnements. La garde canonique `booking_requests_date_availability_guard` continue de protéger les demandes `pending` et `accepted` contre les dimanches, vacances Zone B, jours fériés et absences du coach.
- La fonction générique `guard_coach_in_schedule_dates()` est conservée pour les autres tables auxquelles elle est attachée.
- Test transactionnel PRODUCTION : création d'une demande sur une date ouvrée, déplacement de cette réservation au lundi de Pâques avec statut `cancelled` accepté ; une nouvelle demande active le même jour férié reste refusée. Transaction annulée, aucune ligne conservée.


## Fallback d'occupation anonymisée — ajout du 2 décembre

- Lorsque `get_club_court_capacity` n'existe pas encore (cas PRODUCTION), l'espace joueur appelle désormais `get_player_other_coach_occupancy`, RPC déjà présente dans les deux bases.
- Cette RPC ne retourne que la date, les heures, le numéro de terrain et le statut ; elle n'expose ni nom ni identifiant des autres coachs.
- Le formulaire de réservation combine les occupations des coachs liés et ces occupations anonymisées. Un terrain déjà affecté est retiré des choix ; une occupation sans terrain connu bloque par sécurité. Si aucune des deux sources de capacité n'est disponible, la demande est fermée.
- Limite volontaire : en l'absence du compteur global, une occupation multi-terrains sans affectation précise peut masquer des terrains pourtant libres. C'est un faux négatif prudent, pas un risque de double réservation. La migration complète de capacité quatre terrains reste nécessaire pour retrouver l'affichage précis des terrains restants.
- Tests ajoutés : un autre coach occupant le terrain 2 laisse les terrains 1, 3 et 4 disponibles ; une occupation sans terrain affecté bloque les quatre.
- Dernière campagne sur le commit `96daf31641c96daa7c5b3886af1df5f71dccc5bc` : 189/189 tests Node 20, 189/189 Node 22, syntaxe JavaScript valide, 8/8 tests Playwright Chromium ; Vercel Preview READY à `https://coach-in-test-2-dh1mews07-coaching-axel1.vercel.app`.


### Anti-double-réservation d'un même joueur — 2 décembre 2026

- Le serveur bloque désormais un joueur qui tente de réserver deux cours particuliers qui se chevauchent avec deux coachs différents, même si les terrains sont différents.
- Le serveur bloque également une demande si le joueur possède déjà une séance planifiée avec l'autre coach sur le même intervalle.
- La protection est dans le trigger `booking_requests_coach_overlap_guard` et dans le calcul frontend des durées et terrains. Les demandes non chevauchantes restent possibles.
- Tests transactionnels TEST et PRODUCTION : Axel à 10 h puis Margaux à 10 h pour le même joueur sont refusés ; une demande Margaux à 11 h est acceptée. Une séance existante d'Axel bloque une demande simultanée avec Margaux dans les deux environnements.
- Les transactions de test sont annulées ; aucune réservation ou séance de recette n'est conservée.
- Migration `20261202190000_guard_player_cross_coach_booking_overlap.sql` appliquée dans les deux bases.

### Validation du commit de réservation `0220508f`

- Tests Node : 191/191 réussis sur Node 20 et 191/191 sur Node 22.
- Playwright Chromium : 8/8 réussis.
- Trois workflows GitHub Actions : SUCCESS.
- Vercel Preview du commit `0220508fd89fc5029a1a06828686a102ed918820` : READY, URL `https://coach-in-test-2-dnzh3j8ov-coaching-axel1.vercel.app`.


### Garde croisée joueur / coach — vérification finale

- Le trigger `booking_requests_coach_overlap_guard` et sa fonction `private.guard_coach_booking_overlap()` sont présents dans TEST et PRODUCTION.
- Le serveur bloque un chevauchement du même joueur entre deux coachs, un chevauchement du même coach avec un cours particulier, une séance individuelle ou un collectif, et un terrain déjà occupé.
- Tests transactionnels dans les deux bases : Axel à 10 h puis Margaux à 10 h pour le même joueur sont refusés ; Margaux à 11 h est acceptée ; une séance d'Axel bloque une demande simultanée de Margaux.
- Versions locales appliquées : TEST `20261202154747`, PRODUCTION `20261202154801`. Le fichier canonique est versionné dans la branche sous `20261202190000_guard_player_cross_coach_booking_overlap.sql`.
- Aucun cours ou réservation de recette n'a été conservé ; toutes les transactions de test ont été annulées.



## Convergence PRODUCTION réalisée — 2 décembre 2026, 16 h 05

Les sections précédentes décrivent l'état avant convergence. Les contrôles ci-dessous sont les résultats après application des migrations de convergence en PRODUCTION.

### Schéma et fonctions de capacité

- TEST et PRODUCTION possèdent maintenant exactement 447 colonnes publiques. Comparaison de `table_name`, `column_name`, type, nullabilité et valeur par défaut : aucune différence restante.
- Les 12 fonctions du sous-ensemble capacité partagée (calcul de capacité, RPC joueur anonymisée, synchronisation des occupations, gardes de cours collectifs et séances) ont des définitions identiques dans les deux bases.
- Les triggers correspondants sont identiques, à l'exception d'un trigger supplémentaire en PRODUCTION : `booking_requests.link_player_to_coach_after_booking_acceptance_trigger`. Il est conservé volontairement car il ajoute le lien joueur-coach après acceptation d'une réservation.
- Les migrations PRODUCTION appliquées : `20261202155809`, `20261202155919`, `20261202160030`, `20261202160102`, `20261202160429`.
- Les fichiers de migration correspondants sont versionnés dans cette branche avec les mêmes versions.

### Séries et occurrences Coach B

- PRODUCTION contient maintenant les 8 séries annuelles Margaux et 249 occurrences : 247 planifiées et 2 annulées. Les agrégats par date, horaire, public et statut sont identiques à TEST.
- Mardi soir est découpé sans interruption : 32 occurrences de 17 h 30 à 19 h, puis 32 occurrences de 19 h à 20 h 30. Les trois terrains de la séance partagée de 19 h sont identifiés par le même `shared_activity_id` qu'Axel.
- Les autres `court_count` inconnus restent NULL. Aucune capacité n'a été inventée pour les cours de Margaux dont le nombre de terrains n'est pas établi.
- Les disponibilités hebdomadaires des deux coachs sont identiques entre TEST et PRODUCTION : 14 lignes au total, sans modification des horaires.

### Capacité et réservations

- Le mardi 1er décembre 2026 à 19 h, la capacité renvoie 3 terrains occupés, 1 disponible, capacité connue et plateau partagé.
- À 17 h 30, la capacité reste inconnue à cause d'un cours collectif non affecté à un nombre de terrains ; l'affichage ferme le créneau et la garde serveur refuse une réservation privée par sécurité.
- Test transactionnel PRODUCTION avec le joueur lié aux deux coachs : une demande Axel le vendredi 4 décembre à 10 h 30 est acceptée dans la transaction ; la seconde demande Margaux au même horaire est refusée car le joueur aurait deux cours simultanés. La transaction est annulée, aucune réservation de test n'est conservée.

### Confidentialité RLS

- Sous le rôle `authenticated`, Axel voit 18 séries et 680 collectifs, et aucune série Margaux.
- Margaux voit 8 séries et 249 collectifs, et aucune série Axel.
- Le joueur lié aux deux coachs voit 935 occupations partagées, mais aucune ligne brute de `group_course_series` ou `group_sessions`; il voit ses 3 bilans et ses 2 séances d'entraînement.
- Les 935 occupations PRODUCTION sont composées de 927 collectifs et 8 demandes/réservations privées (5 acceptées, 3 en attente). TEST en compte 930 (927 collectifs et 3 en attente) : l'écart de cinq correspond à cinq réservations acceptées réelles en PRODUCTION, pas à une divergence de planning.
- Une fuite potentielle a été corrigée : `private.get_player_coach_unavailability` filtrait les coachs actifs mais ne vérifiait pas le lien joueur-coach. La fonction joint maintenant `coach_players` avec `auth.uid()`. Test transactionnel : le joueur voit les indisponibilités temporaires de ses deux coachs, mais aucune de celle du troisième coach non lié ; rollback effectué.

### Écarts conservés et sécurité

- Les définitions textuelles de 35 autres fonctions restent différentes entre les environnements. Elles ne sont pas remplacées en bloc : plusieurs différences sont des protections PRODUCTION ou des améliorations de notifications (dédoublonnage, source_id, personnalisation). Les fonctions de réservation, d'annulation, de décision, de rôles et d'invitation ont été comparées ; les variantes PRODUCTION utiles sont conservées.
- Le trigger PRODUCTION d'association après acceptation et le trigger de protection du rôle restent spécifiques à PRODUCTION ; ils ne sont pas supprimés pour obtenir une égalité artificielle avec TEST.
- Les tables `coach_referral_invites`, `coach_referral_links`, `coach_referrals` et `push_delivery_log` ont RLS activé sans politique directe, mais leurs ACL ne donnent accès qu'à `postgres` et `service_role`. Elles restent volontairement privées.
- L'advisor de sécurité signale encore la protection Auth contre les mots de passe compromis désactivée. Le connecteur disponible ne permet pas de modifier ce réglage ; il reste à activer dans Supabase Dashboard / Authentication / Security.
- Les avertissements d'index inutilisés et de politiques permissives multiples sont conservés sans suppression automatique : aucune charge réelle ne justifie de retirer des index ou de fusionner des politiques de rôles distincts.


## Dernière validation de livraison — commit 1ca1abc

- GitHub Actions sur le HEAD 1ca1abc63cd31d6df959333794ce4ee9ef9e5ece : tests Node 20 et Node 22 réussis, tests navigateur Chromium réussis (8/8). Le contrôle Vercel Preview est réussi.
- Vercel Preview du HEAD : READY, URL https://coach-in-test-2-nsf3d6y97-coaching-axel1.vercel.app, configuration reliée à Supabase TEST. Le frontend PRODUCTION n'est pas encore mis à jour tant que la PR #65 n'est pas fusionnée.
- Le check Workers Builds: coach-in-test-2 reste en échec, mais il provient de l'intégration Cloudflare externe. L'hébergement et le déploiement du projet restent Vercel ; aucun déploiement Cloudflare n'est utilisé.
- Edge Function analyze-tennis-video : PRODUCTION v7 active, verify_jwt=true, code identique au v14 de TEST et au fichier source de la PR. Seules les variables Supabase URL et clé publique sont requises.
- Edge Function send-web-push : versions TEST v5 et PRODUCTION v3, code identique.
- Les trois politiques RLS player-only redondantes ont été supprimées en TEST ; elles étaient déjà absentes en PRODUCTION. Test authenticated après suppression : le joueur conserve son profil et ses deux bilans. Les deux bases ont maintenant 72 politiques publiques.
- Le dernier contrôle sécurité conserve quatre tables internes sans politique RLS directe, mais leurs ACL ne donnent aucun accès SELECT à anon ou authenticated ; elles restent réservées à postgres/service_role.
- Deux tâches ne peuvent pas être certifiées automatiquement : activer la protection Auth contre les mots de passe compromis dans Supabase Dashboard / Authentication / Security, et faire la recette caméra/vidéo réelle sur iPhone Safari. Les tests Chromium ne remplacent pas cette dernière.


### Convergence complémentaire vidéo et privilèges — 2 décembre 2026

- TEST et PRODUCTION ont désormais les mêmes 44 jeux de privilèges `authenticated` sur les tables/vues publiques.
- Correction PRODUCTION : droit UPDATE manquant sur `coach_video_analyses`, nécessaire pour partager/mettre à jour une analyse vidéo. La politique RLS continue de limiter l'opération au coach propriétaire et lié.
- Correction PRODUCTION : droit UPDATE sur `profiles` rétabli pour les fiches de joueurs liés ; les droits directs de mutation de `coach_players` et UPDATE de `coach_session_favorites` sont retirés pour correspondre aux RPC et politiques réellement utilisées.
- Le contrôle de type de frappe vidéo accepte les dix valeurs proposées par l'interface, y compris `serve`, `slice` et `smash`, sans retirer la valeur historique `service`.
- Le bucket privé `player-card-photos` et ses politiques sont maintenant alignés entre bases ; les politiques Storage des vidéos sont identiques.
- Tests transactionnels RLS vidéo et photo passés dans les deux environnements, sans conserver de données de test.
- Les migrations PRODUCTION supplémentaires sont versionnées sous les versions appliquées : 20261202160709, 20261202161449, 20261202161522, 20261202161808, 20261202161853 et 20261202161950.


### Dernière garde de réservation — 2 décembre 2026

La migration `20261202162604_reconcile_private_booking_conflict_guards.sql` est appliquée en PRODUCTION. Elle normalise les statuts d'occupation, ignore les séances d'entraînement annulées et conserve le blocage des séances actives d'un autre coach pour le même joueur. Test transactionnel PRODUCTION passé : annulation n'empêche pas une réservation ; séance active bloque ; rollback complet. La garde de date utilise le helper Zone B commun.
