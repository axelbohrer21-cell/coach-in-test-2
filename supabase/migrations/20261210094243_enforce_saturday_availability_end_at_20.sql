-- Enforce the Saturday 20:00 cutoff in the database, not only in the stored schedule.
-- This preserves the current Axel and Margaux Saturday windows and prevents future
-- active or inactive weekly availability rows from being extended beyond 20:00.
CREATE OR REPLACE FUNCTION public.guard_coach_weekly_availability_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if tg_op = 'UPDATE' and new.coach_id <> old.coach_id then
    raise exception 'Un créneau ne peut pas être transféré vers un autre coach.';
  end if;
  if new.weekday not between 1 and 6 then
    raise exception 'Les disponibilités récurrentes sont autorisées du lundi au samedi.';
  end if;
  if new.start_time < time '08:00' or new.end_time > time '22:00' or new.end_time <= new.start_time then
    raise exception 'Les horaires doivent être compris entre 8 h et 22 h et la fin après le début.';
  end if;
  if new.weekday = 6 and new.end_time > time '20:00' then
    raise exception 'Le samedi, les disponibilités doivent se terminer au plus tard à 20 h.';
  end if;
  if mod((extract(hour from new.start_time)::integer * 60 + extract(minute from new.start_time)::integer),30) <> 0
     or mod((extract(hour from new.end_time)::integer * 60 + extract(minute from new.end_time)::integer),30) <> 0 then
    raise exception 'Les horaires doivent respecter des pas de 30 minutes.';
  end if;
  if new.court_number is not null and new.court_number not between 1 and 4 then
    raise exception 'Terrain invalide : choisis un terrain de 1 à 4.';
  end if;
  if new.active and exists (
    select 1
    from public.coach_weekly_availability a
    where a.coach_id = new.coach_id
      and a.weekday = new.weekday
      and a.active
      and a.id <> new.id
      and (new.court_number is null or a.court_number is null or a.court_number = new.court_number)
      and new.start_time < a.end_time
      and new.end_time > a.start_time
  ) then
    raise exception 'Cette plage chevauche déjà une disponibilité publiée sur un terrain commun.';
  end if;
  return new;
end;
$function$;
