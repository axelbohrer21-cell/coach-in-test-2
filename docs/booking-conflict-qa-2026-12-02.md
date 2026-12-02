# Coach In — rapport d'audit SQL et QA PR #65
Date : 2 décembre 2026

## Périmètre et garde-fous

- Branche de travail : `qa/coach-in-finalization-2026-12-02`.
- PR : #65, cible `main`.
- TEST : projet Supabase `whyylgiscrpqoahdzdkv`.
- PRODUCTION : projet Supabase `hniguulywwoakfqfxgrh`.
- Aucun déploiement, merge ou changement de schéma PRODUCTION effectué dans cette campagne.
- Les données synthétiques de réservation ont été créées uniquement dans des transactions terminées par ROLLBACK.

## 1. Comparaison des fonctions SQL de réservation

Comparaison des définitions réelles en TEST et PRODUCTION :

- `private.guard_coach_booking_overlap()` : définition identique.
- `private.max_club_court_occupancy(..., uuid, uuid)` : définition identique.
- `private.get_player_other_coach_occupancy(date,date)` : définition identique.
- `private.review_private_booking(uuid,text,text)` : définition identique avant la correction.
- `private.request_private_booking(uuid,date,time,integer,smallint)` : logique identique ; seul un commentaire décrivant les occupations collectives non affectées différait.
- `private.cancel_private_booking(uuid)` : logique identique ; différence de commentaire uniquement.
- `private.assert_private_booking_date_available()` : différence réelle. TEST appelait `public.is_private_lesson_date_allowed(date)`, tandis que PRODUCTION contenait une copie des dates de vacances et jours fériés.
- Les privilèges `authenticated` sur les RPC publiques et les fonctions privées de réservation sont présents dans les deux bases. TEST accorde aussi `EXECUTE` à `service_role` sur les trois wrappers publics, contrairement à PRODUCTION ; ce privilège supplémentaire n'est pas utilisé par le client et n'a pas été modifié.

Les fonctions de demande et de validation répétaient également des contrôles de conflits sans normaliser les statuts annulés. Une séance d'entraînement marquée « Annulée » pouvait donc être considérée à tort comme une occupation. Les contrôles de cours collectifs et d'occupations partagées n'acceptaient pas non plus uniformément toutes les variantes de statut annulé.

## 2. Migration corrective

Fichier ajouté :

`supabase/migrations/20261202162154_reconcile_private_booking_conflict_guards.sql`

La migration :
- ignore les séances d'entraînement annulées dans les contrôles de demande et de validation ;
- normalise les statuts de cours collectifs et d'occupations partagées avec `lower(coalesce(...))` ;
- conserve les conflits actifs et les protections de capacité ;
- aligne la garde de dates sur le helper commun Zone B, dimanche et jours fériés, avec conversion des indisponibilités en heure `Europe/Paris` ;
- vérifie que chaque fragment SQL attendu existe avant de le remplacer, afin d'échouer explicitement si la définition de départ est inattendue.

État d'application :
- TEST : migration appliquée avec succès, version enregistrée `20261202162154`.
- PRODUCTION : migration exécutée en dry-run transactionnel puis rollback ; aucune modification persistante.
- Aucun cours, réservation, planning, lien coach-joueur ou compteur n'a été modifié par la migration.

## 3. Vérifications transactionnelles

### TEST

Toutes les lignes synthétiques ont été annulées par rollback :

- Une séance d'entraînement « Annulée » à 12 h 30 n'empêche plus la demande Axel à 12 h 30 via la RPC publique appelée sous le rôle `authenticated`.
- Une seconde demande Axel à 13 h 30, immédiatement après un cours 12 h 30–13 h 30, est acceptée : les intervalles adjacents ne sont pas considérés comme chevauchants.
- Une demande Margaux à 12 h 30 pour le même joueur est refusée : un joueur ne peut pas avoir deux cours simultanés avec deux coachs.
- Une séance Axel active à 15 h 00 bloque une nouvelle réservation Axel à 15 h 00.
- Une demande Axel passée par `public.request_private_booking` puis validée par `public.review_private_booking` est acceptée malgré la séance annulée qui chevauche l'horaire ; le statut `accepted` est vérifié avant rollback.
- Dates : lundi de Pâques 29 mars 2027 refusé ; 5 avril 2027 autorisé ; 8 mai 2027 autorisé.

Après rollback, les comptes de contrôle sont revenus à zéro pour les réservations et séances du 8 décembre 2099.

### PRODUCTION

Test transactionnel direct des gardes serveur :
- première réservation Axel à 12 h 30 acceptée ;
- seconde réservation Axel à 13 h 30 acceptée ;
- réservation Margaux à 12 h 30 pour le même joueur refusée par le contrôle anti-chevauchement inter-coachs ;
- RPC publique `review_private_booking` appelée sous `authenticated` : une demande Axel est acceptée et le statut `accepted` est relu avant rollback ;
- garde de dates en PRODUCTION : lundi de Pâques 29 mars 2027 refusé, 8 mai 2027 accepté ;
- rollback complet ; zéro ligne synthétique conservée.

La migration corrective n'a pas été appliquée de façon persistante en PRODUCTION.

### Isolation RLS TEST

Sous le rôle `authenticated` et avec les identités de recette :

- Axel : 18 séries personnelles visibles ; 0 série et 0 collectif brut Margaux visibles.
- Margaux : 8 séries personnelles visibles ; 0 série et 0 collectif brut Axel visibles.
- Joueur lié aux deux coachs : 2 liens coach visibles, 0 série brute, 0 cours collectif brut, 930 occupations partagées visibles.

Les plannings restent donc cloisonnés entre les coachs, tandis que le joueur lié aux deux voit le planning partagé sans accès aux tables collectives internes.

## 4. QA GitHub / Vercel

Commit contrôlé : `eded19722a0f2c91493553d5115493c0caf55f12`.

GitHub Actions :
- Node 20 : 191 tests réussis, 0 échec.
- Node 22 : 191 tests réussis, 0 échec.
- Syntaxe JavaScript : réussie.
- Playwright Chromium : 18 tests réussis, 0 échec.
- Vercel Preview Comments : succès.
- Cloudflare Pages : succès.

Vercel :
- Projet : `coach-in-test-2`.
- Environnement : Preview.
- Branche : `qa/coach-in-finalization-2026-12-02`.
- Déploiement : READY.
- URL : https://coach-in-test-2-21xeyc05t-coaching-axel1.vercel.app
- Page d'accueil : HTTP 200.
- Route d'invitation profonde : HTTP 200, application SPA servie.
- `/src/app.js`, `/src/styles.css`, `/manifest.webmanifest` : HTTP 200.
- `/api/config` : HTTP 200, cible bien le projet Supabase TEST.

Échec externe non bloquant :
- Le check Cloudflare Workers Build échoue avec « Preview creation failed: Authentication error ».
- Il provient de l'application GitHub Cloudflare, pas du build Vercel.
- Vercel reste la plateforme de déploiement retenue ; aucun déploiement Cloudflare n'est utilisé.

## Limites et actions restantes avant livraison

- Plusieurs cours collectifs ont un `court_count` connu mais `court_number = NULL`. La capacité totale de quatre terrains est contrôlée, mais le système ne peut pas prouver automatiquement quel terrain précis est libre. Le champ joueur est donc bien un « terrain souhaité » et le coach doit vérifier le terrain réel avant acceptation. Le parcours actuel permet d'accepter ou refuser, mais pas de réaffecter le terrain ; ne pas inventer une affectation 1/2/3 sans confirmation du club.
- Les tests Playwright utilisent un client Supabase simulé ; ils ne constituent pas une recette de connexion réelle avec les comptes personnels.
- La caméra, l'enregistrement et l'analyse vidéo doivent encore être testés physiquement sur iPhone Safari.
- La protection Supabase Auth contre les mots de passe compromis est désactivée et doit être activée dans Dashboard > Authentication > Security.
- La migration corrective présente dans la branche reste à appliquer en PRODUCTION après autorisation.
- La PR #65 reste ouverte ; aucun merge ni déploiement PRODUCTION n'a été effectué.

## Avertissement sur un ancien script SQL manuel

`supabase/007_shared_court_booking_conflicts.sql` est un ancien script manuel qui remplace directement une RPC publique avec une logique antérieure. Il ne doit pas être exécuté : il ne reprend pas l'ensemble des protections actuelles de délai minimal, de capacité globale quatre terrains et de chevauchement inter-coachs. Les migrations versionnées dans `supabase/migrations/` sont la source de vérité.


---

## Mise à jour finale — 2 décembre 2026, 16 h 30

Cette section remplace les états de livraison et d'application indiqués plus haut.

### Migration corrective des conflits — TEST et PRODUCTION

- Le fichier de migration est maintenant `supabase/migrations/20261202162604_reconcile_private_booking_conflict_guards.sql`.
- TEST avait appliqué la même migration sous la version `20261202162154`.
- Après dry-run transactionnel réussi, la migration a été appliquée de façon persistante en PRODUCTION sous la version `20261202162604`.
- La garde de date PRODUCTION utilise maintenant le helper commun `public.is_private_lesson_date_allowed(date)`, avec les règles Zone B et l'exception du 8 mai.
- Les contrôles de conflits normalisent les statuts et ignorent les séances d'entraînement annulées. Les séances actives d'un autre coach continuent de bloquer une réservation simultanée pour le même joueur.
- Test transactionnel PRODUCTION : une séance Margaux « Annulée » le vendredi 4 décembre à 10 h 30 n'empêche pas la demande Axel au même horaire ; une séance Margaux « Prévue » à 12 h bloque la demande Axel au même horaire pour le même joueur. Rollback complet ; aucune donnée de test conservée.

### État QA mis à jour

- TEST et PRODUCTION ont maintenant 447 colonnes publiques identiques.
- Les disponibilités hebdomadaires des deux coachs sont identiques entre bases.
- Les 8 séries Margaux et 249 occurrences (247 planifiées, 2 annulées) sont identiques.
- Les 44 tables/vues publiques ont les mêmes privilèges `authenticated`.
- Les politiques Storage sont identiques ; le bucket privé `player-card-photos` est présent dans les deux bases.
- Les contrôles RLS vidéo, photo, profil joueur, liens coach-joueur et indisponibilités sont passés en transactions annulées.
- La contrainte SQL vidéo accepte les dix valeurs de frappe proposées par l'interface ; le droit UPDATE manquant sur `coach_video_analyses` et le droit UPDATE sur `profiles` sont corrigés.
- Dernière campagne GitHub : 191 tests Node 20, 191 tests Node 22, 9 tests Chromium et 9 tests WebKit iPhone emulé réussis. Le check externe Cloudflare Workers échoue toujours sur son authentification ; Vercel Preview est READY.
- La production frontend reste sur `main`. Aucune fusion ni promotion frontend n'a été effectuée, car l'intégration GitHub Cloudflare reste active alors que l'hébergement demandé est Vercel uniquement. La désinstallation de cette application n'est pas accessible avec les permissions disponibles.
