-- Use the shared Zone B date rule as the single source of truth for
-- private booking inserts and updates, while retaining the coach-absence guard.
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
    raise exception 'Les cours particuliers ne sont pas autorisés pendant les vacances scolaires, les dimanches ou les jours fériés (sauf le 8 mai).';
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

-- Both existing triggers performed the same date check. The canonical
-- trigger above keeps date rules and coach absence checks in one place.
drop trigger if exists guard_booking_request_dates on public.booking_requests;
drop trigger if exists guard_private_booking_date on public.booking_requests;
drop function if exists private.guard_private_booking_date();
