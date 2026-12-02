alter table public.player_challenges
  add column if not exists last_observation_date date;

-- Existing automatic challenges must not count their creation window twice.
update public.player_challenges
set last_observation_date = (created_at at time zone 'UTC')::date
where tracking_mode = 'frequency_3'
  and last_observation_date is null;

-- Supports the coach-scoped three-observation-day window used by progression.
create index if not exists idx_evaluations_player_coach_date
  on public.evaluations (player_id, created_by, evaluated_at desc);
