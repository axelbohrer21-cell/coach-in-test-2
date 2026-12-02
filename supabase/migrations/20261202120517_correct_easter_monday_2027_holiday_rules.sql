-- Correct the 2027 Easter Monday date consistently in frontend-facing SQL
-- validation and the private booking guard. Historical migrations remain immutable.

create or replace function public.is_private_lesson_date_allowed(p_date date)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select extract(isodow from p_date)::integer <> 7
    and not public.is_zone_b_school_holiday(p_date)
    and (
      p_date = date '2027-05-08'
      or p_date not in (
        date '2026-11-01',
        date '2026-11-11',
        date '2026-12-25',
        date '2027-01-01',
        date '2027-03-29',
        date '2027-05-01',
        date '2027-05-06',
        date '2027-05-17'
      )
    );
$function$;

create or replace function private.assert_private_booking_date_available()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_start_local timestamp;
  v_end_local timestamp;
  v_start_tz timestamptz;
  v_end_tz timestamptz;
begin
  if new.status not in ('pending', 'accepted') then
    return new;
  end if;

  if new.session_date is null or new.start_time is null
     or new.duration_minutes not in (60, 90, 120)
     or new.coach_id is null then
    raise exception 'Informations de réservation invalides.';
  end if;

  if not public.is_private_lesson_date_allowed(new.session_date) then
    raise exception 'Les cours particuliers ne sont pas disponibles le dimanche, pendant les vacances scolaires ou les jours fériés (sauf le 8 mai).';
  end if;

  v_start_local := new.session_date + new.start_time;
  v_end_local := v_start_local + make_interval(mins => new.duration_minutes);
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

comment on function private.assert_private_booking_date_available() is
  'Blocks private bookings on Sundays, Zone B school holidays, public holidays except 8 May, and during the coach personal unavailability.';
