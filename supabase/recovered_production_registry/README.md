# Production migration registry recovery

**Source:** `supabase_migrations.schema_migrations` on the production project.  
**Recovered:** 19 December 2026.  
**Scope:** 30 production registry entries with neither an exact version-prefix file nor a same-normalized-name candidate in the audited Git tree.

## Result

- 30/30 registry entries had non-empty `statements`.
- 76,629 characters of SQL were archived.
- Copies are under `supabase/recovered_production_registry/`.
- Files use `.sql.recovered.txt`; they are not CLI migrations and must not be executed or moved into `supabase/migrations/` without separate source review.
- Project-specific identifiers were redacted before committing. The files are archival working copies, not byte-identical originals.

## Recovered versions

- `20261115234911` — `004_shared_player_profiles_prod_compat` — [archive](./20261115234911_004_shared_player_profiles_prod_compat.sql.recovered.txt)
- `20261115234922` — `006_separate_coach_followups_prod_compat` — [archive](./20261115234922_006_separate_coach_followups_prod_compat.sql.recovered.txt)
- `20261115234931` — `007_notification_rpc_permissions_prod_compat` — [archive](./20261115234931_007_notification_rpc_permissions_prod_compat.sql.recovered.txt)
- `20261115234940` — `008_private_session_notes_and_invoker_views_prod_compat` — [archive](./20261115234940_008_private_session_notes_and_invoker_views_prod_compat.sql.recovered.txt)
- `20261115234957` — `010_primary_admin_account_prod_compat` — [archive](./20261115234957_010_primary_admin_account_prod_compat.sql.recovered.txt)
- `20261115235058` — `016_lock_down_rpc_permissions` — [archive](./20261115235058_016_lock_down_rpc_permissions.sql.recovered.txt)
- `20261115235107` — `017_document_database_catalog` — [archive](./20261115235107_017_document_database_catalog.sql.recovered.txt)
- `20261116091822` — `replace_return_of_serve_with_user_approved_full_lists` — [archive](./20261116091822_replace_return_of_serve_with_user_approved_full_lists.sql.recovered.txt)
- `20261116213932` — `link_video_corrections_to_evaluations` — [archive](./20261116213932_link_video_corrections_to_evaluations.sql.recovered.txt)
- `20261116214012` — `qualify_video_followup_rls_ownership` — [archive](./20261116214012_qualify_video_followup_rls_ownership.sql.recovered.txt)
- `20261119112926` — `deduplicate_player_notifications` — [archive](./20261119112926_deduplicate_player_notifications.sql.recovered.txt)
- `20261119114552` — `refresh_video_followups_schema_cache` — [archive](./20261119114552_refresh_video_followups_schema_cache.sql.recovered.txt)
- `20261120114513` — `add_unique_player_color_palette` — [archive](./20261120114513_add_unique_player_color_palette.sql.recovered.txt)
- `20261122093742` — `index_coach_session_favorites_session_id` — [archive](./20261122093742_index_coach_session_favorites_session_id.sql.recovered.txt)
- `20261122103426` — `coach_physical_training_library` — [archive](./20261122103426_coach_physical_training_library.sql.recovered.txt)
- `20261123155511` — `share_coach_unavailability_safely_with_players` — [archive](./20261123155511_share_coach_unavailability_safely_with_players.sql.recovered.txt)
- `20261124093013` — `add_push_subscriptions_production` — [archive](./20261124093013_add_push_subscriptions_production.sql.recovered.txt)
- `20261124150928` — `enable_production_web_push_delivery` — [archive](./20261124150928_enable_production_web_push_delivery.sql.recovered.txt)
- `20261124151057` — `install_pg_net_for_push_delivery` — [archive](./20261124151057_install_pg_net_for_push_delivery.sql.recovered.txt)
- `20261124153645` — `realtime_shared_coach_player_workspace_updates` — [archive](./20261124153645_realtime_shared_coach_player_workspace_updates.sql.recovered.txt)
- `20261124153727` — `harden_push_trigger_and_player_schedule_rpc` — [archive](./20261124153727_harden_push_trigger_and_player_schedule_rpc.sql.recovered.txt)
- `20261124161426` — `personalize_evaluation_notifications` — [archive](./20261124161426_personalize_evaluation_notifications.sql.recovered.txt)
- `20261204173632` — `notification_inbox_clarity_and_seven_day_retention` — [archive](./20261204173632_notification_inbox_clarity_and_seven_day_retention.sql.recovered.txt)
- `20261209235032` — `fix_player_color_constraint_palette_alignment` — [archive](./20261209235032_fix_player_color_constraint_palette_alignment.sql.recovered.txt)
- `20261215143107` — `open_private_lessons_8_to_22_except_group_courses` — [archive](./20261215143107_open_private_lessons_8_to_22_except_group_courses.sql.recovered.txt)
- `20261215144255` — `coach_weekly_planning_weekends_until_20_sunday_unbookable` — [archive](./20261215144255_coach_weekly_planning_weekends_until_20_sunday_unbookable.sql.recovered.txt)
- `20261216160421` — `harden_linked_player_card_rpc_search_path_20261216` — [archive](./20261216160421_harden_linked_player_card_rpc_search_path_20261216.sql.recovered.txt)
- `20261216160733` — `move_player_card_definer_into_private_schema_20261216` — [archive](./20261216160733_move_player_card_definer_into_private_schema_20261216.sql.recovered.txt)
- `20261217173030` — `revoke_public_execute_from_trigger_functions` — [archive](./20261217173030_revoke_public_execute_from_trigger_functions.sql.recovered.txt)
- `20261217173034` — `revoke_remaining_trigger_only_function_execute` — [archive](./20261217173034_revoke_remaining_trigger_only_function_execute.sql.recovered.txt)

## Required handling

1. Compare archived bodies against the Git candidates and historical branches.
2. Keep the production migration history separate from preproduction-only fixes.
3. Review any redacted values and environment assumptions independently.
4. Establish dependencies and verify syntax/behavior in an isolated database.
5. Do not replay any archive against production or preproduction as a shortcut.


## Security finding

The archived production migration `20261124150928_enable_production_web_push_delivery` originally contained a VAPID private-key literal passed to `vault.create_secret`. The archive copy replaces it with `REDACTED_VAPID_PRIVATE_KEY`. A read-only comparison confirmed that the original literal matches the currently stored production Vault secret. Treat the active key as exposed within the migration-registry access boundary and plan a coordinated rotation. No Vault secret, public key, push subscription, Edge Function, or production setting was changed. Do not rewrite the historical migration.
