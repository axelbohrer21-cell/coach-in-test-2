-- Monday 18:30–19:30 must use one court for Axel and two for Margaux.
-- Axel had two active one-court series (Terrain 1 and Terrain 2).
-- Keep Terrain 1, disable the duplicate Terrain 2 series, and cancel only
-- its future scheduled sessions. Historical sessions remain untouched.
with target_series as (
  select s.id
  from public.group_course_series s
  join public.profiles p on p.id = s.coach_id
  where p.email = 'coacha@gmail.com'
    and s.weekday = 1
    and s.start_time = time '18:30'
    and s.end_time = time '19:30'
    and s.active = true
    and s.title ilike '%Terrain 2%'
)
update public.group_sessions gs
set status = 'cancelled'
from target_series ts
where gs.series_id = ts.id
  and gs.session_date >= date '2026-12-10'
  and gs.status = 'scheduled';

with target_series as (
  select s.id
  from public.group_course_series s
  join public.profiles p on p.id = s.coach_id
  where p.email = 'coacha@gmail.com'
    and s.weekday = 1
    and s.start_time = time '18:30'
    and s.end_time = time '19:30'
    and s.active = true
    and s.title ilike '%Terrain 2%'
)
update public.group_course_series s
set active = false
from target_series ts
where s.id = ts.id
  and s.active = true;
