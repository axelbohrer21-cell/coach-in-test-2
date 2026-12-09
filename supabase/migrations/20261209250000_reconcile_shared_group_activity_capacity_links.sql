-- Reconcile shared-activity links with the approved weekly court plan.
-- Monday 18:00–19:30 is two separate coach activities; do not deduplicate them.
-- Wednesday 15:00–19:30 is shared/coached and must count each plateau once.
-- Tuesday 19:00–20:30 remains shared and is intentionally unchanged.
-- Only future occurrences from 2026-12-10 onward are updated; historical rows are retained.

-- TEST had incorrectly linked Coach B's Monday course to Coach A's separate
-- Monday 18:30–19:30 activity. Clear only that exact shared link.
update public.group_course_series s
set shared_activity_id = null
from public.profiles p
where s.coach_id = p.id
  and lower(p.email) = 'coachb@gmail.com'
  and s.weekday = 1
  and s.start_time = time '18:00'
  and s.end_time = time '19:30'
  and s.shared_activity_id = 'b3f42c8e-81a7-4a2d-b54a-31b7f7c29a10'::uuid;

update public.group_sessions g
set shared_activity_id = null
from public.group_course_series s
join public.profiles p on p.id = s.coach_id
where g.series_id = s.id
  and lower(p.email) = 'coachb@gmail.com'
  and s.weekday = 1
  and s.start_time = time '18:00'
  and s.end_time = time '19:30'
  and g.session_date >= date '2026-12-10'
  and g.shared_activity_id = 'b3f42c8e-81a7-4a2d-b54a-31b7f7c29a10'::uuid;

-- The three Wednesday plateaus are co-coached shared activities. Use the same
-- stable activity IDs as Coach A so capacity is deduplicated to 3 courts.
update public.group_course_series s
set shared_activity_id = '31500000-0000-4000-8000-000000000001'::uuid
where s.coach_id = (select p.id from public.profiles p where lower(p.email) = 'coachb@gmail.com')
  and s.weekday = 3 and s.start_time = time '15:00' and s.end_time = time '16:30'
  and s.shared_activity_id is distinct from '31500000-0000-4000-8000-000000000001'::uuid;

update public.group_sessions g
set shared_activity_id = '31500000-0000-4000-8000-000000000001'::uuid
from public.group_course_series s
where g.series_id = s.id
  and s.coach_id = (select p.id from public.profiles p where lower(p.email) = 'coachb@gmail.com')
  and s.weekday = 3 and s.start_time = time '15:00' and s.end_time = time '16:30'
  and g.session_date >= date '2026-12-10'
  and g.shared_activity_id is distinct from '31500000-0000-4000-8000-000000000001'::uuid;

update public.group_course_series s
set shared_activity_id = '31650000-0000-4000-8000-000000000002'::uuid
where s.coach_id = (select p.id from public.profiles p where lower(p.email) = 'coachb@gmail.com')
  and s.weekday = 3 and s.start_time = time '16:30' and s.end_time = time '18:00'
  and s.shared_activity_id is distinct from '31650000-0000-4000-8000-000000000002'::uuid;

update public.group_sessions g
set shared_activity_id = '31650000-0000-4000-8000-000000000002'::uuid
from public.group_course_series s
where g.series_id = s.id
  and s.coach_id = (select p.id from public.profiles p where lower(p.email) = 'coachb@gmail.com')
  and s.weekday = 3 and s.start_time = time '16:30' and s.end_time = time '18:00'
  and g.session_date >= date '2026-12-10'
  and g.shared_activity_id is distinct from '31650000-0000-4000-8000-000000000002'::uuid;

update public.group_course_series s
set shared_activity_id = '1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid
where s.coach_id = (select p.id from public.profiles p where lower(p.email) = 'coachb@gmail.com')
  and s.weekday = 3 and s.start_time = time '18:00' and s.end_time = time '19:30'
  and s.shared_activity_id is distinct from '1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid;

update public.group_sessions g
set shared_activity_id = '1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid
from public.group_course_series s
where g.series_id = s.id
  and s.coach_id = (select p.id from public.profiles p where lower(p.email) = 'coachb@gmail.com')
  and s.weekday = 3 and s.start_time = time '18:00' and s.end_time = time '19:30'
  and g.session_date >= date '2026-12-10'
  and g.shared_activity_id is distinct from '1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid;
