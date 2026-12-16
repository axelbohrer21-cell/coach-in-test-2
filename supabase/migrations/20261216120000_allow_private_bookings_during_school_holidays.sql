-- Allow private lessons during Zone B school holidays outside the child-stage window.
-- Sundays and public holidays remain closed, except May 8. Holiday stages occupy courts 1–3,
-- Monday to Friday, 09:30–16:30; court 4 remains bookable when club capacity permits.

create or replace function public.is_zone_b_school_holiday(p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select exists (
    select 1
    from (values
      (date '2026-10-17', date '2026-11-01'),
      (date '2026-12-19', date '2027-01-03'),
      (date '2027-02-20', date '2027-03-07'),
      (date '2027-04-17', date '2027-05-02'),
      (date '2027-10-23', date '2027-11-07'),
      (date '2027-12-18', date '2028-01-02'),
      (date '2028-02-05', date '2028-02-20'),
      (date '2028-04-08', date '2028-04-23')
    ) as holidays(starts_on, ends_on)
    where p_date between starts_on and ends_on
  );
$function$;

create or replace function public.is_private_lesson_date_allowed(p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select extract(isodow from p_date)::integer <> 7
    and (
      (extract(month from p_date)::integer = 5 and extract(day from p_date)::integer = 8)
      or p_date not in (
        date '2026-11-01', date '2026-11-11', date '2026-12-25',
        date '2027-01-01', date '2027-03-29', date '2027-05-01',
        date '2027-05-06', date '2027-05-17',
        date '2027-11-01', date '2027-11-11', date '2027-12-25',
        date '2028-01-01', date '2028-04-17', date '2028-05-01',
        date '2028-05-25', date '2028-06-05'
      )
    );
$function$;

create or replace function public.is_private_lesson_slot_allowed(
  p_date date,
  p_start_time time without time zone,
  p_duration_minutes integer,
  p_court_number smallint
)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select public.is_private_lesson_date_allowed(p_date)
    and p_start_time is not null
    and p_duration_minutes in (60, 90, 120)
    and p_court_number between 1 and 4
    and not (
      public.is_zone_b_school_holiday(p_date)
      and extract(isodow from p_date)::integer between 1 and 5
      and p_court_number between 1 and 3
      and p_start_time < time '16:30'
      and (p_start_time + make_interval(mins => p_duration_minutes)) > time '09:30'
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

  if not public.is_private_lesson_slot_allowed(
    new.session_date, new.start_time, new.duration_minutes, new.court_number
  ) then
    raise exception 'Ce créneau est fermé : dimanche, jour férié ou terrain occupé par un stage enfants de 9 h 30 à 16 h 30.';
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
      and a.season_start = private.coach_season_start(new.session_date)
      and a.weekday = extract(isodow from new.session_date)::smallint
      and a.active = true
      and a.start_time <= new.start_time
      and a.end_time >= (new.start_time + make_interval(mins => new.duration_minutes))
      and (a.court_number is null or a.court_number = new.court_number)
  ) then
    raise exception 'Ce créneau ne fait pas partie des disponibilités publiées par le coach pour cette saison.';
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
