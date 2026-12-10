-- Margaux: Saturday private-lesson availability is outside the collective block.
-- The collective-work window is 09:30-13:00; private lessons are bookable
-- before it (08:00-09:30) and after it (13:00-22:00).
-- This only updates the existing availability row; no SQL function is created.

update public.coach_weekly_availability
set start_time = time '13:00',
    end_time = time '22:00'
where coach_id = 'e9aae5ee-3731-4a28-a023-85567724b674'
  and weekday = 6
  and active = true
  and start_time = time '12:00'
  and end_time = time '13:30';
