# Supabase preproduction migration registry recovery

**Source:** `supabase_migrations.schema_migrations` on preproduction project `whyylgiscrpqoahdzdkv`  
**Recovered:** 19 December 2026  
**Scope:** 49 registry versions with no reliable matching source in the audited Git tree.

## Result

- 49 of 49 rows contained a non-empty `statements` array.
- 49 archival text copies were added under `supabase/recovered_registry/`.
- Total SQL text recovered: 336,721 characters.
- These files use the suffix `.sql.recovered.txt`; they are **not** Supabase CLI migrations and must not be executed or moved into `supabase/migrations/` without a separate review.
- The copies are not byte-identical to the registry because environment-specific identifiers were redacted before committing.

## Redactions applied

- 1 JWT and its associated Bearer token.
- 5 UUID literals (including coach-specific identifiers).
- 20 email addresses.
- Project reference strings, where present.

No literal password/private-key assignment was detected by the basic scan. This is not a comprehensive secret-scanning guarantee; review the files before any reuse.

## Recovered versions

- `20261115185403` — `secure_rpc_and_fix_booking_profile_policies` — [archive](./20261115185403_secure_rpc_and_fix_booking_profile_policies.sql.recovered.txt)
- `20261115185614` — `secure_player_views_with_invoker_rls` — [archive](./20261115185614_secure_player_views_with_invoker_rls.sql.recovered.txt)
- `20261115185629` — `make_profile_role_immutable` — [archive](./20261115185629_make_profile_role_immutable.sql.recovered.txt)
- `20261124090809` — `add_push_subscriptions` — [archive](./20261124090809_add_push_subscriptions.sql.recovered.txt)
- `20261124091127` — `enqueue_push_notifications` — [archive](./20261124091127_enqueue_push_notifications.sql.recovered.txt)
- `20261124091202` — `secure_vapid_secret_access` — [archive](./20261124091202_secure_vapid_secret_access.sql.recovered.txt)
- `20261125165403` — `planning_agent_read_only_suggestions` — [archive](./20261125165403_planning_agent_read_only_suggestions.sql.recovered.txt)
- `20261125165409` — `planning_agent_read_only_suggestions` — [archive](./20261125165409_planning_agent_read_only_suggestions.sql.recovered.txt)
- `20261125165452` — `planning_agent_invoker_security` — [archive](./20261125165452_planning_agent_invoker_security.sql.recovered.txt)
- `20261125165515` — `planning_agent_profile_role_rls_fix` — [archive](./20261125165515_planning_agent_profile_role_rls_fix.sql.recovered.txt)
- `20261125165735` — `planning_agent_align_zone_b_holidays` — [archive](./20261125165735_planning_agent_align_zone_b_holidays.sql.recovered.txt)
- `20261125171756` — `preprod_restore_missing_app_schema` — [archive](./20261125171756_preprod_restore_missing_app_schema.sql.recovered.txt)
- `20261125171806` — `preprod_fix_player_color_palette` — [archive](./20261125171806_preprod_fix_player_color_palette.sql.recovered.txt)
- `20261125171946` — `preprod_align_constraints_and_default_grants` — [archive](./20261125171946_preprod_align_constraints_and_default_grants.sql.recovered.txt)
- `20261125172005` — `preprod_fix_restored_table_grants` — [archive](./20261125172005_preprod_fix_restored_table_grants.sql.recovered.txt)
- `20261125172047` — `preprod_tighten_participant_rls` — [archive](./20261125172047_preprod_tighten_participant_rls.sql.recovered.txt)
- `20261125172327` — `preprod_finish_fk_indexes_and_push_rls` — [archive](./20261125172327_preprod_finish_fk_indexes_and_push_rls.sql.recovered.txt)
- `20261126104055` — `planning_agent_use_shared_occupancy_only` — [archive](./20261126104055_planning_agent_use_shared_occupancy_only.sql.recovered.txt)
- `20261127215156` — `capacity_guard_fix_test_only` — [archive](./20261127215156_capacity_guard_fix_test_only.sql.recovered.txt)
- `20261127215236` — `capacity_rpc_cast_test_fix` — [archive](./20261127215236_capacity_rpc_cast_test_fix.sql.recovered.txt)
- `20261127215309` — `capacity_same_coach_guards_test_only` — [archive](./20261127215309_capacity_same_coach_guards_test_only.sql.recovered.txt)
- `20261127215719` — `capacity_confirmed_counts_test_only` — [archive](./20261127215719_capacity_confirmed_counts_test_only.sql.recovered.txt)
- `20261127215743` — `capacity_rpc_invoker_wrapper` — [archive](./20261127215743_capacity_rpc_invoker_wrapper.sql.recovered.txt)
- `20261127215830` — `capacity_b_only_confirmed_counts` — [archive](./20261127215830_capacity_b_only_confirmed_counts.sql.recovered.txt)
- `20261202111339` — `enforce_private_booking_school_holidays_and_coach_absences` — [archive](./20261202111339_enforce_private_booking_school_holidays_and_coach_absences.sql.recovered.txt)
- `20261202121314` — `enforce_private_booking_school_holidays_and_coach_absences` — [archive](./20261202121314_enforce_private_booking_school_holidays_and_coach_absences.sql.recovered.txt)
- `20261202121426` — `correct_zone_b_return_dates_and_easter_collective_guard` — [archive](./20261202121426_correct_zone_b_return_dates_and_easter_collective_guard.sql.recovered.txt)
- `20261202122921` — `get_player_other_coach_occupancy` — [archive](./20261202122921_get_player_other_coach_occupancy.sql.recovered.txt)
- `20261205071417` — `restore_player_card_settings_and_secure_coach_access` — [archive](./20261205071417_restore_player_card_settings_and_secure_coach_access.sql.recovered.txt)
- `20261205102507` — `allow_coach_a_children_collective_days` — [archive](./20261205102507_allow_coach_a_children_collective_days.sql.recovered.txt)
- `20261205103018` — `restore_collective_weekday_constraint_before_schedule_confirmation` — [archive](./20261205103018_restore_collective_weekday_constraint_before_schedule_confirmation.sql.recovered.txt)
- `20261205115513` — `allow_margaux_monday_shared_plateau_split` — [archive](./20261205115513_allow_margaux_monday_shared_plateau_split.sql.recovered.txt)
- `20261205115531` — `allow_margaux_monday_split_first_half` — [archive](./20261205115531_allow_margaux_monday_split_first_half.sql.recovered.txt)
- `20261205115551` — `allow_margaux_monday_split_series` — [archive](./20261205115551_allow_margaux_monday_split_series.sql.recovered.txt)
- `20261205115612` — `restore_coach_b_schedule_validators` — [archive](./20261205115612_restore_coach_b_schedule_validators.sql.recovered.txt)
- `20261209215322` — `repair_player_card_settings_legacy_columns` — [archive](./20261209215322_repair_player_card_settings_legacy_columns.sql.recovered.txt)
- `20261209215336` — `remove_legacy_integer_player_card_rpc` — [archive](./20261209215336_remove_legacy_integer_player_card_rpc.sql.recovered.txt)
- `20261209215456` — `align_remaining_coach_role_and_booking_triggers` — [archive](./20261209215456_align_remaining_coach_role_and_booking_triggers.sql.recovered.txt)
- `20261211083057` — `add_player_card_tennis_identity_fields` — [archive](./20261211083057_add_player_card_tennis_identity_fields.sql.recovered.txt)
- `20261216160116` — `align_test_constraints_with_production_20261216` — [archive](./20261216160116_align_test_constraints_with_production_20261216.sql.recovered.txt)
- `20261216160125` — `align_test_player_color_palette_with_production_20261216` — [archive](./20261216160125_align_test_player_color_palette_with_production_20261216.sql.recovered.txt)
- `20261216160340` — `align_test_booking_schedule_and_player_card_rpcs_with_production_20261216` — [archive](./20261216160340_align_test_booking_schedule_and_player_card_rpcs_with_production_20261216.sql.recovered.txt)
- `20261216160441` — `sync_test_function_definitions_with_production_20261216` — [archive](./20261216160441_sync_test_function_definitions_with_production_20261216.sql.recovered.txt)
- `20261216160455` — `align_test_function_execute_grants_with_production_20261216` — [archive](./20261216160455_align_test_function_execute_grants_with_production_20261216.sql.recovered.txt)
- `20261216160737` — `move_player_card_definer_into_private_schema_20261216` — [archive](./20261216160737_move_player_card_definer_into_private_schema_20261216.sql.recovered.txt)
- `20261216161127` — `align_test_notification_and_shared_occupancy_indexes_cron_20261216` — [archive](./20261216161127_align_test_notification_and_shared_occupancy_indexes_cron_20261216.sql.recovered.txt)
- `20261216161139` — `align_test_player_lookup_indexes_with_production_20261216` — [archive](./20261216161139_align_test_player_lookup_indexes_with_production_20261216.sql.recovered.txt)
- `20261217163030` — `revoke_public_execute_from_trigger_functions_20261217` — [archive](./20261217163030_revoke_public_execute_from_trigger_functions_20261217.sql.recovered.txt)
- `20261217171403` — `revoke_remaining_trigger_only_function_execute_20261217` — [archive](./20261217171403_revoke_remaining_trigger_only_function_execute_20261217.sql.recovered.txt)

## Required next steps

1. Compare each archived statement body with candidate files and Git history.
2. Keep environment-specific preproduction corrections out of the production migration chain.
3. Replace redacted values only from an independently verified environment mapping.
4. Reconstruct dependencies and run syntax/behavior tests in an isolated Supabase environment.
5. Never replay these archived sources on production or preproduction as a recovery shortcut.


## Production registry recovery

A separate read-only query was made against production project `hniguulywwoakfqfxgrh` for the **30 versions** without an exact prefix match or a same-normalized-name source in the audited Git tree.

- 30 of 30 rows contain a non-empty `statements` array.
- 76,629 characters of SQL were recovered.
- 30 archival copies were added under `supabase/recovered_registry/production/`.
- These are also `.sql.recovered.txt` files, outside the CLI migration folder and not executable by the Supabase CLI.
- Redactions: 1 JWT and its Bearer token, 6 UUID literals, 4 email addresses and the production project reference where present.

The production-only archives include compatibility and environment-specific entries. They must not be merged into the canonical production chain by filename alone. Compare their SQL with the 54 same-name candidates and with the migration history before classifying them.


## Candidate-source comparison and divergent archives

A lexical SQL-token comparison was run against the migration statement arrays stored in each registry. The comparison ignores SQL comments and whitespace, but preserves string literals, identifiers, operators and punctuation. It is a useful exact-token check, not a full PostgreSQL semantic proof.

- Preproduction: among 40 same-normalized-name candidates, **32/40** have identical token streams. The remaining 8 differ and have separate expurgated registry copies under `supabase/recovered_registry/preprod_divergent/`.
- Preproduction: all 6 semantic-name candidates differ at token level; all 6 have separate expurgated copies in the same folder.
- Production: among 54 same-normalized-name candidates, **47/54** have identical token streams. The remaining 7 differ and have separate expurgated copies under `supabase/recovered_registry/production_divergent/`.
- One production version (`20261217235303 update_coach_profile_securely`) had two local candidate files; both match the registry token stream.
- The eight registry rows with empty `statements` arrays each have an exact-version SQL file in the repository.

This leaves no unexplained source gap in the current inventory: exact-version local files, token-identical candidates, four PR #218 sources, and the recovered archival copies account for the mismatches. The remaining task is to review the 21 divergent candidate pairs (15 same-name and 6 semantic) and decide which canonical file/version should be retained; do not rename, reorder or replay them automatically.
