-- Margaux: Saturday collective courses finish at 12:00.
-- Private lessons are available before the collective block (08:00-09:30)
-- and after it (12:00-22:00). The collective series remain 09:30-11:00
-- and 11:00-12:00. No SQL function is created or duplicated.

update public.coach_weekly_availability
set start_time = time '12:00',
    end_time = time '22:00'
where coach_id = 'e9aae5ee-3731-4a28-a023-85567724b674'
  and weekday = 6
  and active = true
  and start_time = time '13:00'
  and end_time = time '22:00';
