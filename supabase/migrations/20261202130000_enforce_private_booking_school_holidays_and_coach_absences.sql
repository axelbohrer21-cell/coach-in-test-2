-- Enforce private-lesson date restrictions and coach absences at the database boundary.
-- Season 2026-2027, Academy Aix-Marseille (Zone B), Europe/Paris local dates.
-- The 8 May exception is explicitly retained.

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

  -- Sundays are always unavailable.
  if extract(isodow from new.session_date) = 7 then
    raise exception 'Les cours particuliers ne sont pas disponibles le dimanche.';
  end if;

  -- Official Zone B 2026-2027 school holidays (inclusive departure date,
  -- through the day before the official morning return).
  if new.session_date between date '2026-10-17' and date '2026-11-01'
     or new.session_date between date '2026-12-19' and date '2027-01-03'
     or new.session_date between date '2027-02-20' and date '2027-03-07'
     or new.session_date between date '2027-04-17' and date '2027-05-02' then
    raise exception 'Les cours particuliers sont suspendus pendant les vacances scolaires Zone B.';
  end if;

  -- National public holidays falling in the 2026-2027 coaching season.
  -- 8 May 2027 is the only permitted exception.
  if new.session_date in (
    date '2026-11-11',
    date '2026-12-25',
    date '2027-01-01',
    date '2027-04-05',
    date '2027-05-01',
    date '2027-05-06',
    date '2027-05-17'
  ) then
    raise exception 'Les cours particuliers ne sont pas disponibles les jours fériés (sauf le 8 mai).';
  end if;

  v_start_local := new.session_date + new.start_time;
  v_end_local := v_start_local + make_interval(mins => new.duration_minutes);
  v_start_tz := v_start_local at time zone 'Europe/Paris';
  v_end_tz := v_end_local at time zone 'Europe/Paris';

  -- A coach's individual unavailability blocks any overlapping request,
  -- irrespective of the selected court.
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

drop trigger if exists booking_requests_date_availability_guard on public.booking_requests;
create trigger booking_requests_date_availability_guard
before insert or update of coach_id, session_date, start_time, duration_minutes, status
on public.booking_requests
for each row
execute function private.assert_private_booking_date_available();

comment on function private.assert_private_booking_date_available() is
  'Blocks private bookings on Sundays, Zone B school holidays, public holidays except 8 May, and during the coach personal unavailability.';
