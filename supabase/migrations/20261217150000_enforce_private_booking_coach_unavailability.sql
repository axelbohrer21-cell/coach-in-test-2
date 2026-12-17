-- Enforce coach time-off blocks on the server for both booking requests and coach decisions.
-- The client already filters coach_unavailability; this trigger closes the direct-RPC gap.
-- Times in booking_requests are club-local wall time (Europe/Paris); absences are timestamptz.

create or replace function private.enforce_coach_unavailability_for_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_start timestamptz;
  v_end timestamptz;
begin
  if new.status not in ('pending', 'accepted') then
    return new;
  end if;

  if new.coach_id is null
     or new.session_date is null
     or new.start_time is null
     or new.duration_minutes not in (60, 90, 120) then
    return new;
  end if;

  v_start := (new.session_date + new.start_time) at time zone 'Europe/Paris';
  v_end := v_start + make_interval(mins => new.duration_minutes);

  if exists (
    select 1
    from public.coach_unavailability u
    where u.coach_id = new.coach_id
      and u.starts_at < v_end
      and u.ends_at > v_start
  ) then
    raise exception 'Le coach a bloqué ce créneau pour une indisponibilité.';
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_coach_unavailability_for_booking() from public, anon, authenticated;

drop trigger if exists booking_requests_00_coach_unavailability_guard on public.booking_requests;

create trigger booking_requests_00_coach_unavailability_guard
before insert or update of coach_id, session_date, start_time, duration_minutes, status
on public.booking_requests
for each row
execute function private.enforce_coach_unavailability_for_booking();
