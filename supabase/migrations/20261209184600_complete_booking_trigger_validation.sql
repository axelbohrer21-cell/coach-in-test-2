-- Enforce booking rules at the row level as a second line of defense.
-- The public booking RPCs remain the primary entry points; RLS denies direct
-- INSERT/UPDATE to authenticated clients. This trigger also protects trusted
-- database write paths from creating bookings that violate core rules.

-- Keep the May 8 public-holiday exception recurring every year. Sundays and
-- Zone B school holidays remain blocked even when they fall on May 8.
create or replace function public.is_private_lesson_date_allowed(p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select extract(isodow from p_date)::integer <> 7
    and not public.is_zone_b_school_holiday(p_date)
    and (
      (extract(month from p_date)::integer = 5 and extract(day from p_date)::integer = 8)
      or p_date not in (
        date '2026-11-01', date '2026-11-11', date '2026-12-25',
        date '2027-01-01', date '2027-03-29', date '2027-05-01',
        date '2027-05-06', date '2027-05-17'
      )
    );
$function$;

create or replace function private.assert_private_booking_date_available()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_start_local timestamp;
  v_end_local timestamp;
  v_start_tz timestamptz;
  v_end_tz timestamptz;
begin
  if new.status not in ('pending','accepted') then
    return new;
  end if;

  if new.session_date is null or new.start_time is null
     or new.duration_minutes not in (60,90,120)
     or new.coach_id is null or new.player_id is null
     or new.court_number is null or new.court_number not between 1 and 4 then
    raise exception 'Informations de réservation invalides.';
  end if;

  if extract(minute from new.start_time)::integer not in (0,30)
     or extract(second from new.start_time) <> 0 then
    raise exception 'Le départ doit être à l’heure pile ou à la demi-heure.';
  end if;

  if not public.is_private_lesson_date_allowed(new.session_date) then
    raise exception 'Les cours particuliers ne sont pas autorisés pendant les vacances scolaires, les dimanches ou les jours fériés (sauf le 8 mai).';
  end if;

  if not exists (
    select 1 from public.coach_players cp
    where cp.coach_id = new.coach_id and cp.player_id = new.player_id
  ) then
    raise exception 'Le joueur doit être lié à ce coach pour réserver.';
  end if;

  v_start_local := new.session_date + new.start_time;
  v_end_local := v_start_local + make_interval(mins => new.duration_minutes);

  if (v_start_local at time zone 'Europe/Paris') < now() + interval '30 minutes' then
    raise exception 'La réservation doit être effectuée au moins 30 minutes avant le début du cours.';
  end if;

  if not exists (
    select 1
    from public.coach_weekly_availability a
    where a.coach_id = new.coach_id
      and a.weekday = extract(isodow from new.session_date)::smallint
      and a.active = true
      and a.start_time <= new.start_time
      and a.end_time >= (new.start_time + make_interval(mins => new.duration_minutes))
      and (a.court_number is null or a.court_number = new.court_number)
  ) then
    raise exception 'Ce créneau ne fait pas partie des disponibilités publiées par le coach.';
  end if;

  v_start_tz := v_start_local at time zone 'Europe/Paris';
  v_end_tz := v_end_local at time zone 'Europe/Paris';

  if exists (
    select 1
    from public.coach_unavailability u
    where u.coach_id = new.coach_id
      and u.starts_at is not null
      and u.ends_at is not null
      and u.ends_at > u.starts_at
      and u.starts_at < v_end_tz
      and u.ends_at > v_start_tz
  ) then
    raise exception 'Le coach est indisponible sur ce créneau.';
  end if;

  return new;
end;
$function$;
