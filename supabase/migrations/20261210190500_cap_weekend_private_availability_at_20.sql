-- Weekend private lessons: Saturday availability ends at 20:00 for Axel and Margaux.
-- Sunday remains closed. No booking rules or coach/player relationships are changed.

update public.coach_weekly_availability a
set end_time = time '20:00',
    updated_at = now()
from public.profiles p
where p.id = a.coach_id
  and p.role = 'coach'
  and p.first_name in ('Axel', 'Margaux')
  and a.weekday = 6
  and a.active = true
  and a.end_time > time '20:00';

update public.coach_weekly_availability a
set active = false,
    updated_at = now()
from public.profiles p
where p.id = a.coach_id
  and p.role = 'coach'
  and p.first_name in ('Axel', 'Margaux')
  and a.weekday = 0
  and a.active = true;
