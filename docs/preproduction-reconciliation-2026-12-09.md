# Réconciliation de préproduction — 9 décembre 2026

Ce document est un **journal d'intervention**, pas un fichier de migration à exécuter. Il décrit les opérations appliquées uniquement au projet Supabase Test `whyylgiscrpqoahdzdkv`. Aucune migration ni donnée n'a été appliquée à Supabase Production.

## Résultat vérifié

- 42 tables publiques et RLS activée sur les 42 tables dans chaque environnement.
- 478 colonnes publiques ; mêmes noms, types, nullabilité et valeurs par défaut.
- 79 politiques RLS publiques ; définitions identiques.
- 64 déclencheurs publics ; définitions identiques.
- Les 50 fonctions publiques de Production sont présentes en Test. Deux fonctions supplémentaires restent propres au Test : `get_private_booking_suggestions` et `notify_player_new_evaluation`. Elles ne sont pas supprimées sans revue de leur usage.
- Les disponibilités hebdomadaires et les séries collectives actives sont identiques : Axel 9 disponibilités / 38 séries ; Margaux 13 disponibilités / 14 séries.
- Les séances futures programmées à partir du 10/12/2026 sont identiques : 852 pour Axel et 289 pour Margaux.
- Les anciennes séances annulées ont été conservées. Leur nombre diffère entre les bases, car le Test contenait déjà un historique de séries générées auparavant.
- Les relations coach/joueur sont des données d'environnement et n'ont pas été copiées : le Test et la Production n'ont pas le même jeu de comptes liés.

## Migrations enregistrées par Supabase Test

Les versions ci-dessous ont été générées côté base par l'outil Supabase. Elles ne correspondent pas toutes aux horodatages des fichiers du dépôt. Les fichiers sources indiqués sont déjà présents dans `supabase/migrations/`.

| Version Test | Nom enregistré | Source du dépôt |
|---|---|---|
| 20261209215108 | sync_coach_a_precise_group_course_split | `20261209210000_sync_coach_a_precise_group_course_split.sql` |
| 20261209215322 | repair_player_card_settings_legacy_columns | SQL correctif décrit ci-dessous |
| 20261209215327 | player_card_settings_and_post_group_availability | `20261203072323_player_card_settings_and_post_group_availability.sql` |
| 20261209215328 | index_player_card_settings_updated_by | `20261203072410_index_player_card_settings_updated_by.sql` |
| 20261209215330 | unified_player_card_tier_and_rating | `20261203072541_unified_player_card_tier_and_rating.sql` |
| 20261209215332 | global_player_card_metrics | `20261203072849_global_player_card_metrics.sql` |
| 20261209215334 | save_shared_player_card_overrides | `20261203073255_save_shared_player_card_overrides.sql` |
| 20261209215336 | remove_legacy_integer_player_card_rpc | SQL correctif décrit ci-dessous |
| 20261209215337 | move_card_save_rpc_to_private_schema | `20261203073518_move_card_save_rpc_to_private_schema.sql` |
| 20261209215339 | coach_schedule_coherence_guards | `20261207130000_coach_schedule_coherence_guards.sql` |
| 20261209215340 | private_session_recurrence_groups | `20261207150000_private_session_recurrence_groups.sql` |
| 20261209215456 | align_remaining_coach_role_and_booking_triggers | SQL correctif décrit ci-dessous |
| 20261209215555 | resync_coach_weekly_availability_after_schema_repair | `20261209203000_sync_coach_weekly_availability.sql` |

## Correctifs SQL spécifiques au Test

### Colonnes de la fiche joueur

La table `player_card_settings` existait déjà dans le Test avec une ancienne définition. Elle était vide avant correction. Le correctif a :
- converti `overall_override` de `integer` en `smallint` ;
- ajouté `updated_by uuid references public.profiles(id)`, puis imposé `NOT NULL` ;
- supprimé l'ancienne politique de lecture `player_card_settings_select_self_or_linked_coach`, remplacée par les politiques actuelles du fichier source ;
- supprimé l'ancienne surcharge RPC `save_player_card_settings(uuid,text,integer,jsonb)`, après installation de la signature `smallint`.

### SQL des correctifs spécifiques

`repair_player_card_settings_legacy_columns` :

```sql
alter table public.player_card_settings
  alter column overall_override type smallint using overall_override::smallint;
alter table public.player_card_settings
  add column if not exists updated_by uuid references public.profiles(id);
alter table public.player_card_settings
  alter column updated_by set not null;
drop policy if exists player_card_settings_select_self_or_linked_coach
  on public.player_card_settings;
```

`remove_legacy_integer_player_card_rpc` :

```sql
drop function if exists public.save_player_card_settings(uuid,text,integer,jsonb);
```

`align_remaining_coach_role_and_booking_triggers` a créé/remplacé les fonctions `protect_profile_role()`, `link_player_to_coach_after_booking_acceptance()` et `purge_expired_coach_in_notifications()`, a remplacé le trigger de protection du rôle et a créé le trigger de liaison après acceptation d'une réservation. La fonction de purge est présente mais aucun job cron n'a été planifié en Test.

### Déclencheurs de rôle et de réservation

Le correctif a remplacé l'ancien déclencheur `profiles_role_immutable` par `protect_profile_role_trigger`, ajouté le déclencheur `link_player_to_coach_after_booking_acceptance_trigger`, et ajouté la fonction de purge des notifications expirées. Le comportement est aligné sur les fonctions présentes en Production.

## Écart conservé volontairement

La Production planifie le nettoyage automatique des notifications après 7 jours. Le Test contient encore 3 notifications coach et 4 notifications joueur plus anciennes que 7 jours. La fonction de purge existe en Test, mais son job cron n'a pas été programmé afin de ne pas supprimer ces données de test.

## Point bloquant avant tout `supabase db push`

Les historiques `supabase_migrations.schema_migrations` des environnements ne sont pas alignés sur les horodatages des fichiers versionnés. Ne pas lancer `supabase db push` ni rejouer manuellement les fichiers de synchronisation de planning avant une réconciliation contrôlée de l'historique, environnement par environnement. La migration de planning contient des mises à jour de statut et une génération de séances ; elle ne doit pas être rejouée aveuglément.

## Sécurité de déploiement

- `main` reste la branche de production, mais le déploiement Git automatique de `main` est désactivé ; une mise en production doit être déclenchée manuellement après validation explicite.
- `qa/**` peut créer une Preview Vercel protégée.
- Les variables Preview/Development sont distinctes des variables Production.
- Cette intervention n'a effectué aucun déploiement Production et aucune écriture sur Supabase Production.
