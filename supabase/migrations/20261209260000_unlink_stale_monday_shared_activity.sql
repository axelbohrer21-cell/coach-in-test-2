-- Monday 18:00–19:30 for Margaux is a separate course, not a shared
-- activity with Axel's cancelled legacy 18:00–21:00 series.
-- Keep the coach schedules and court counts unchanged; remove only the
-- stale shared-activity metadata from future Margaux sessions.
with target_series as (
  select s.id
  from public.group_course_series s
  join public.profiles p on p.id = s.coach_id
  where p.email = 'coachb@gmail.com'
    and s.weekday = 1
    and s.start_time = time '18:00'
    and s.end_time = time '19:30'
    and s.active = true
    and s.shared_activity_id is not null
)
update public.group_sessions gs
set shared_activity_id = null
from target_series ts
where gs.series_id = ts.id
  and gs.session_date >= date '2026-12-10'
  and gs.shared_activity_id is not null;

with target_series as (
  select s.id
  from public.group_course_series s
  join public.profiles p on p.id = s.coach_id
  where p.email = 'coachb@gmail.com'
    and s.weekday = 1
    and s.start_time = time '18:00'
    and s.end_time = time '19:30'
    and s.active = true
    and s.shared_activity_id is not null
)
update public.group_course_series s
set shared_activity_id = null
from target_series ts
where s.id = ts.id
  and s.shared_activity_id is not null;
