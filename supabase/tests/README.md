# Coach In — tests Supabase / pgTAP

## Objectif

Ce dossier commence une suite pgTAP reproductible pour vérifier les invariants de sécurité du schéma Coach In. Le premier fichier est volontairement limité aux contrats de catalogue : activation RLS, vues en `security_invoker`, privilèges directs et présence des policies attendues.

Il ne remplace pas les tests comportementaux déjà exécutés en préproduction (isolation Coach A / Coach B / joueur, réservations, messagerie et Storage). Les tests comportementaux avec identités synthétiques doivent être ajoutés ensuite dans une base locale isolée, sans toucher à la préproduction ou à la production.

## Prérequis

- PostgreSQL local ou base de test jetable, jamais une URL de production.
- Schéma Coach In construit à partir des scripts SQL du dépôt.
- Extension pgTAP installée dans le schéma `extensions`.
- Rôles Supabase usuels disponibles (`anon`, `authenticated`).

## État du bootstrap local — vérification du 19/12/2026

Le bootstrap ne peut pas encore être lancé de façon sûre et reproductible :

- Le dépôt ne contient pas de `supabase/config.toml`.
- Les scripts de base `001_initial_schema.sql` à `015_seed_confirmed_partial_criteria.sql` sont placés directement dans `supabase/`, et non dans le dossier standard `supabase/migrations/`.
- Deux scripts portent le préfixe `006` (`006_separate_coach_followups.sql` et `006_shared_court_occupancy.sql`) et deux portent le préfixe `007` (`007_notification_rpc_permissions.sql` et `007_shared_court_booking_conflicts.sql`). Ils ne constituent donc pas une séquence CLI ordonnée par leur seul nom.
- Le dossier `supabase/migrations/` commence par `018_combined_coach_admin_account.sql`, puis contient les migrations horodatées jusqu'au 18/12/2026. Elles dépendent du schéma et des objets créés par les scripts historiques.
- `supabase/ORDRE_INSTALLATION.md` décrit une procédure manuelle et certaines migrations complémentaires, mais ne fournit pas un manifeste complet et non ambigu de toutes les étapes historiques et horodatées.
- Dans l'environnement d'exécution de l'audit, aucun binaire `docker`, `supabase` ou `psql` n'est disponible. Node.js et npm seuls ne fournissent pas un moteur PostgreSQL Supabase avec Auth, Storage, Realtime et extensions.

**Décision de sécurité :** ne pas inventer un ordre, ne pas déplacer/renommer les migrations existantes, ne pas exécuter ces scripts sur un projet distant et ne pas installer une extension sur la préproduction pour contourner ce blocage. Aucun bootstrap ni test pgTAP n'a été exécuté.

## Exécution pgTAP dans le restore drill isolé

Le workflow existant `.github/workflows/nightly-encrypted-backup.yml` restaure déjà une sauvegarde chiffrée dans un conteneur PostgreSQL jetable, sans connexion à Supabase pendant la restauration. La branche d'audit ajoute à cette étape :

1. installation de l'extension `postgresql-17-pgtap` dans le conteneur PostgreSQL jetable ;
2. exécution de `supabase/tests/rls_catalog.test.sql` contre la base restaurée ;
3. exécution via `pg_prove`, qui interprète le flux TAP et fait échouer le job si une assertion échoue.

Cette voie permet de tester les contrats de catalogue sur un instantané restauré et isolé, sans dépendre d'un ordre de migrations reconstruit. Elle ne constitue **pas** un bootstrap Supabase CLI local complet : Auth, Storage, Realtime et les parcours API/RLS avec identités authentifiées ne sont pas simulés par ce test. Le workflow de sauvegarde ne lance pas cette étape sur un événement `pull_request` ; elle s'exécutera après un backup réussi lors d'un lancement planifié ou manuel du workflow une fois le changement intégré. Le test ne doit jamais être redirigé vers une URL distante.

## Exécution prévue

Après validation d'un manifeste de bootstrap complet et création d'une base locale isolée, exécuter :

```sh
psql "$LOCAL_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_catalog.test.sql
```

Le script exécute 18 assertions de catalogue puis termine par `ROLLBACK`. Il ne crée aucun utilisateur, ne modifie aucune donnée métier et n'appelle aucune RPC applicative.

## Prochaine extension

1. Reconstituer et valider l'ordre exact des scripts historiques et des migrations horodatées, y compris les dépendances des scripts 006/007 en doublon.
2. Mettre en place un bootstrap local Supabase CLI complet, isolé et reproductible.
3. Exécuter les 18 assertions pgTAP et corriger le test lui-même si nécessaire, sans modifier les policies à l'aveugle.
4. Ajouter des tests pgTAP transactionnels avec quatre identités synthétiques (deux coachs, joueur partagé, joueur non associé).
5. Ajouter les tests de réservation positifs et négatifs, puis deux connexions distinctes pour les collisions réellement concurrentes.
6. Tester les suppressions Storage via l'API Storage sur un environnement jetable.
7. Ajouter le workflow CI uniquement après validation du bootstrap complet.

## Écart entre le registre de préproduction et le dépôt — vérification complémentaire

Lecture seule du registre Supabase du projet de préproduction `whyylgiscrpqoahdzdkv` et comparaison avec les noms de fichiers SQL suivis dans la branche auditée :

- Le registre distant contient **230 entrées de migration**.
- Le dépôt contient **211 fichiers SQL** sous `supabase/` (ce total inclut les fichiers de test et de rollback, qui ne sont pas tous des migrations applicatives).
- **131 versions** du registre ont un fichier local dont le nom commence exactement par la même version.
- Parmi les **99 versions sans correspondance exacte de préfixe**, 40 ont un nom normalisé identique à un fichier local mais une version différente ; 6 ont un candidat sémantique à vérifier ; 4 sources du 19/12/2026 ont été retrouvées dans la branche de la PR #218 ; 49 entrées restent sans source fiable identifiée.
- Les quatre migrations du 19/12/2026 (`atomic_group_series_creation_and_coach_schedule_identity`, `group_series_creation_idempotency`, `group_course_creation_idempotency`, `restore_group_series_creation_idempotency`) sont présentes dans la branche `feat/coach-managed-group-courses` de la PR #218, qui n'est pas fusionnée dans `main`.
- Il contient aussi plusieurs migrations explicitement propres à la préproduction (`preprod_restore_missing_app_schema`, `preprod_fix_player_color_palette`, `preprod_move_privileged_rpcs_to_private`, etc.) sans fichier local portant le même nom.

Ce comptage est un contrôle de traçabilité des versions et des noms, **pas une preuve que 99 scripts sont absents** : certaines versions distantes semblent correspondre à des fichiers locaux renommés ou réhorodatés. Le contenu exact appliqué pour ces versions n'est pas récupérable à partir du seul registre. Il faut donc produire une table de correspondance version distante → fichier source / commit / hash, ou retrouver les scripts originaux, avant de prétendre reconstruire la préproduction à l'identique.

La préproduction n'a été interrogée qu'en lecture seule. Aucune migration n'a été rejouée, créée ou modifiée sur le projet distant.


## Rapprochement détaillé du registre distant

Le rapport `docs/SUPABASE_MIGRATION_RECONCILIATION_2026-12-19.md` détaille le rapprochement du registre de préproduction avec les fichiers SQL suivis : 230 versions distantes, 209 fichiers SQL source, 131 préfixes identiques, 40 candidats au même nom mais version différente, 6 candidats sémantiques et 49 entrées sans source fiable identifiée après récupération de quatre sources dans la PR #218. Ces catégories ne constituent pas une preuve d'équivalence de contenu. Le rapport documente les quatre sources retrouvées dans la PR #218 et les objets d'idempotence observés en lecture seule sur la préproduction.


### Vérification finale de l'état courant en préproduction (lecture seule)

- La fonction exposée est bien `public.create_group_course_series_with_sessions(p_request_id uuid, p_series jsonb, p_sessions jsonb)` et `prosecdef=false` (SECURITY INVOKER).
- La table temporaire `public.group_course_creation_requests` n'existe plus.
- Les préférences des coachs actifs contiennent exactement un `coach_a` et un `coach_b`.

Ces observations sont cohérentes avec la migration finale retrouvée dans la PR #218 et avec la séparation des identités de planning. Elles restent des contrôles d'état, pas un test de concurrence ou un essai d'écriture. Aucun enregistrement n'a été modifié.
