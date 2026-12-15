# Coach In — Phase 1 baseline audit
Date: 2026-12-15

## Scope and safety
- Production Supabase project: `hniguulywwoakfqfxgrh`.
- Preproduction Supabase project: `whyylgiscrpqoahdzdkv`.
- Git repository: `axelbohrer21-cell/coach-in-test-2`.
- Baseline commit on `main`: `35b77d6343dbd9de3d4431d0ec32c323418ef98c`.
- Isolated work branch: `audit/phase-1-base-security-2026-12-15`.
- No production database or production application changes were made during this audit.

## Verified baseline
- Both Supabase projects expose 42 public tables and 80 public RLS policies.
- Production migration history extends through 2026-12-15; preproduction migration history ends on 2026-12-11.
- Migration histories are divergent and must not be reconciled by blindly replaying all migrations.
- Schema comparison identified constraint/default differences in: `training_sessions`, `evaluations`, `player_profile_details`, `push_delivery_log`.
- Production has four active scheduled cron jobs.
- Production has eight registered push subscriptions.
- Latest main-branch CI run on the baseline commit succeeded (2026-12-15).
- Current main CI workflow does not run the Chromium/WebKit browser E2E suite; a separate QA workflow exists but is not triggered by ordinary main pushes.

## Production schedule data requiring reconciliation
- `group_course_series`: Axel has 37 active and 19 inactive rows; Margaux has 14 active rows.
- All 51 active series currently have `court_number IS NULL`.
- Axel's schedule contains repeated active intervals, including duplicate-looking records. These need row-level comparison before any update.
- Margaux's production series include Monday, Tuesday, Wednesday, Thursday and Saturday sessions; no Friday collective series is listed.
- Do not overwrite series or availability until the intended canonical schedule is confirmed against the approved schedule and current session/occupancy records.

## Security observations
- Public tables have RLS enabled (42/42).
- Authenticated-only booking RPC access was verified for the inspected booking functions.
- Privileged `is_admin` implementation is in the private schema; the public wrapper is not executable by authenticated or anonymous roles.
- This is a structural review only, not a complete adversarial authorization test with real coach/player accounts.

## Required next steps before production changes
1. Obtain/verify a restorable production backup or provider snapshot. Backup creation and restore verification are not exposed by the currently available connector actions.
2. Produce a complete schema diff (columns, defaults, constraints, indexes, triggers, functions, grants and policies) and reconcile the four identified table differences.
3. Produce a migration reconciliation plan from the actual production schema; do not bulk-replay preproduction migrations.
4. Only then proceed to schedule and booking corrections in isolated preproduction, followed by browser tests and controlled production release.
