-- Synchronise the recurring private-lesson availability for the two active Coach In coaches.
-- Group sessions remain separate and continue to block their own courts/times.
-- This migration only replaces weekly availability rows for Axel and Margaux.
-- It does not modify bookings, players, coach-player links, group sessions or other coaches.

do $$
declare
  v_axel_count integer;
  v_margaux_count integer;
  v_axel_id uuid;
  v_margaux_id uuid;
begin
  select count(*), (array_agg(id))[1] into v_axel_count, v_axel_id
  from public.profiles
  where role = 'coach' and first_name = 'Axel';

  select count(*), (array_agg(id))[1] into v_margaux_count, v_margaux_id
  from public.profiles
  where role = 'coach' and first_name = 'Margaux';

  if v_axel_count <> 1 or v_margaux_count <> 1 then
    raise exception 'Expected exactly one coach profile for Axel and Margaux; found Axel %, Margaux %',
      v_axel_count, v_margaux_count;
  end if;

  delete from public.coach_weekly_availability
  where coach_id in (v_axel_id, v_margaux_id);

  insert into public.coach_weekly_availability
    (coach_id, weekday, start_time, end_time, court_number, active)
  values
    -- Axel: Monday to Saturday, with his Wednesday evening and Friday evening windows.
    (v_axel_id, 1, '08:00', '17:00', null, true),
    (v_axel_id, 2, '08:00', '17:30', null, true),
    (v_axel_id, 3, '09:30', '14:00', null, true),
    (v_axel_id, 3, '21:00', '22:00', null, true),
    (v_axel_id, 4, '08:00', '17:30', null, true),
    (v_axel_id, 5, '08:00', '17:30', null, true),
    (v_axel_id, 5, '20:00', '22:00', null, true),
    (v_axel_id, 6, '08:00', '09:30', null, true),
    (v_axel_id, 6, '14:30', '20:00', null, true),

    -- Margaux: availability outside the fixed group-course blocks.
    (v_margaux_id, 1, '08:00', '18:00', null, true),
    (v_margaux_id, 1, '21:00', '22:00', null, true),
    (v_margaux_id, 2, '08:00', '12:00', null, true),
    (v_margaux_id, 2, '14:00', '17:30', null, true),
    (v_margaux_id, 2, '20:30', '22:00', null, true),
    (v_margaux_id, 3, '08:00', '09:30', null, true),
    (v_margaux_id, 3, '12:30', '13:30', null, true),
    (v_margaux_id, 3, '21:00', '22:00', null, true),
    (v_margaux_id, 4, '08:00', '18:00', null, true),
    (v_margaux_id, 4, '19:30', '22:00', null, true),
    (v_margaux_id, 5, '08:00', '22:00', null, true),
    (v_margaux_id, 6, '08:00', '09:30', null, true),
    (v_margaux_id, 6, '12:00', '20:00', null, true);
end;
$$;
