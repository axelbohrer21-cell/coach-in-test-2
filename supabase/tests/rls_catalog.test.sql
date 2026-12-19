-- Coach In: pgTAP schema/security contract checks.
-- Run only against an isolated local/test database after applying repository migrations.
create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

begin;

select plan(17);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'profiles has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.coach_players'::regclass),
  'coach_players has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.training_sessions'::regclass),
  'training_sessions has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.evaluations'::regclass),
  'evaluations has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.coach_session_notes'::regclass),
  'coach_session_notes has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.booking_requests'::regclass),
  'booking_requests has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.coach_weekly_availability'::regclass),
  'coach_weekly_availability has row-level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.coach_player_messages'::regclass),
  'coach_player_messages has row-level security enabled'
);

select ok(
  (
    select count(*) = 5
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'v'
      and c.relname = any (array[
        'coach_player_invitation_inbox',
        'player_evaluation_criteria',
        'player_evaluations',
        'player_sessions',
        'player_video_analyses'
      ])
      and c.reloptions @> array['security_invoker=true']
  ),
  'all five player-facing views use security_invoker'
);

select ok(
  not has_table_privilege('anon', 'public.coach_session_notes', 'SELECT')
  and not has_table_privilege('anon', 'public.coach_session_notes', 'INSERT')
  and not has_table_privilege('anon', 'public.coach_session_notes', 'UPDATE')
  and not has_table_privilege('anon', 'public.coach_session_notes', 'DELETE'),
  'anon has no direct table privileges on private coach session notes'
);

select ok(
  (
    select count(*) = 5
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'coach_referral_invites',
        'coach_referral_links',
        'coach_referrals',
        'push_delivery_log',
        'push_delivery_receipts'
      ])
  ) = false
  and not exists (
    select 1
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name = any (array[
        'coach_referral_invites',
        'coach_referral_links',
        'coach_referrals',
        'push_delivery_log',
        'push_delivery_receipts'
      ])
      and grantee in ('anon', 'authenticated')
      and privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
  ),
  'referral and push-delivery tables remain closed without direct client grants'
);

select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='coach_players' and policyname='coach_players_select_own' and cmd='SELECT'),
  'coach_players has its coach-scoped SELECT policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='training_sessions' and policyname='training_sessions_coach_or_player_select' and cmd='SELECT'),
  'training_sessions has its coach/player SELECT policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='evaluations' and policyname='evaluations_coach_or_player_select' and cmd='SELECT'),
  'evaluations has its coach/player SELECT policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='coach_session_notes' and policyname='coach_session_notes_owner_all' and cmd='ALL'),
  'private session notes have their owner-only ALL policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='coach_player_messages' and policyname='messages_thread_read' and cmd='SELECT'),
  'messages have their conversation-scoped SELECT policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='booking_requests' and policyname='booking_requests_select_coach_or_player' and cmd='SELECT'),
  'booking requests have their coach/player SELECT policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname='public' and tablename='coach_weekly_availability' and policyname='coach_weekly_availability_select_coach_or_linked_player' and cmd='SELECT'),
  'weekly availability has its coach/linked-player SELECT policy'
);

select * from finish();

rollback;
