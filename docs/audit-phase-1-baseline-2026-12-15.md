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


## Phase 2 — schedule and court occupancy audit (read-only, 2026-12-15)

### Canonical private availability
The previously validated weekly private-lesson windows were recovered and used to prepare, but not execute, a data migration:
- Axel: Monday 08:00–17:00; Thursday 08:00–17:30; Friday 08:00–17:30 and 20:00–22:00; Saturday 08:00–09:30 and 14:30–20:00. No private availability Tuesday, Wednesday or Sunday.
- Margaux: Monday 08:00–18:00 and 21:00–22:00; Tuesday 08:00–12:00, 14:00–17:30 and 20:30–22:00; Wednesday 08:00–09:30, 12:30–13:30 and 21:00–22:00; Thursday 08:00–18:00 and 19:30–22:00; Friday 08:00–22:00; Saturday 08:00–09:30 and 12:00–20:00. No Sunday availability.
- Current production availability remains incorrectly broad for both coaches: Mon–Fri 08:00–22:00, Sat/Sun 08:00–20:00.
- Prepared migration: `supabase/migrations/20261215160000_set_verified_coach_private_availability.sql`. It deactivates the old active rows (does not delete them) and inserts the validated windows. It is committed only on the isolated audit branch and has not been applied to either database.

### Collective schedule comparison
- Margaux's 14 active collective series match the validated weekly collective schedule. No collective-series change is proposed for Margaux.
- Axel's active series require reconciliation against the validated schedule. In particular, Monday is stored as 17:00–18:30 and 18:30–19:30 for adults, whereas the approved schedule is 17:00–18:00 children, 18:00–19:30 adults, 19:30–21:00 adults. Tuesday 17:30–19:00 is stored as adults, whereas the approved schedule says children. Friday 17:30–20:00 is split into adult-labelled series, whereas the approved schedule says children. These are data mismatches, not evidence that Axel is not supposed to work at those times.
- Simultaneous rows for different courts are not automatically duplicate lessons or coach off-hours; the number of courts and shared-activity grouping must be respected.

### Court occupancy
- Every scheduled group session inspected has a matching `shared_court_occupancy` row (1,427 scheduled sessions); cancelled group sessions have no occupancy row (388 cancelled sessions).
- All group occupancy rows have `court_number IS NULL`; therefore exact per-court allocation cannot be verified from these rows alone.
- When rows sharing the same `shared_activity_id` are correctly treated as one shared activity (rather than summed once per coach), calculated demand peaks at four courts, not above the four-court complex capacity. The initial raw sum double-counted shared activities and is not a valid capacity measure.
- No direct overlapping occupancy rows with the same explicit court number were found, but this is a limited check because collective occupancy has no explicit court number.
- Three future Axel sessions remain scheduled from an inactive series titled “Cours collectif enfants · Samedi vacances · Terrain 1”: 2026-12-19, 2027-02-20 and 2027-04-17. They are marked scheduled and occupy a court despite their source series being inactive. Do not cancel them until confirmed whether these special holiday sessions are intentional.

### Correction boundary
- Do not change Margaux's collective planning.
- Prepare only the private availability correction for both coaches.
- Keep Axel's collective mismatches and the three inactive-series holiday sessions as separate issues requiring safe reconciliation.
- No production or preproduction database changes were made in this phase.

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


## Addendum — user confirmation of Axel schedule (2026-12-15)

### Private lesson availability
The user updated and confirmed Axel's private-lesson windows:
- Monday 08:00–17:00 and 21:00–22:00.
- Tuesday 08:00–17:30 and 20:30–22:00.
- Wednesday 08:00–09:30, 12:30–14:00 and 21:00–22:00.
- Thursday 08:00–17:30 and 19:00–22:00.
- Friday unchanged: 08:00–17:30 and 20:00–22:00.
- Saturday unchanged: 08:00–09:30 and 14:30–20:00.
- Sunday unchanged: unavailable.
The private-availability migration was updated accordingly. It remains on the isolated audit branch and has not been applied to production or preproduction.

### Axel collective audience corrections requested
- Tuesday 17:30–19:00: change audience from adults to children.
- Friday 17:30–20:00: all active series in that interval change audience from adults to children.
- Match the existing children-series convention by setting `target_sessions = 30` and changing the title prefix to “Cours collectifs enfants”; preserve times, court rows and shared-activity grouping.
- A guarded migration was prepared for these five active series only. It aborts unless exactly five matching adult series are found.
- Margaux's collective series are untouched.

### Monday discrepancy — explain before any correction
The production data currently has:
- 17:00–18:30: two adult-labelled series (Terrain 1 and Terrain 2).
- 18:30–19:30: one adult-labelled series (Terrain 1).
- 19:30–21:00: two adult-labelled series (Terrain 1 and Terrain 2).
Compared with the approved Monday structure (17:00–18:00 children; 18:00–19:30 adults; 19:30–21:00 adults), the 17:00–18:30 block is wrongly labelled adults and crosses the 18:00 transition. The 18:30–19:30 adult block exists only on Terrain 1, so the exact court distribution for 18:00–19:30 also needs confirmation before reshaping rows. No Monday collective change has been prepared or applied.

### Scope boundary
The user explicitly excluded the court-occupancy point from this intervention. Do not investigate or change court-occupancy records as part of these corrections.


### Monday decision confirmed by user
The user explicitly confirmed on 2026-12-15 that Monday's current collective structure should remain as it is. No Monday collective series, times, audience labels, terrain rows or grouping should be changed. The Monday discrepancy is therefore closed as an intentional keep-as-is decision, not an outstanding correction.


### Migration ordering safeguard
The two proposed migration filenames were moved to versions 20261215160000 and 20261215160100 so they sort after the latest production migration versions already recorded (20261215143107 and 20261215144255). The earlier filenames were removed from the audit branch. This avoids introducing new migrations with timestamps older than already-applied production migrations.
