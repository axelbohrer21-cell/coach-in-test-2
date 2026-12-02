-- Enforce the half-hour booking grid at the database boundary.
-- Frontend validation is not sufficient because RPC/direct inserts can bypass it.

create or replace function private.enforce_booking_half_hour_start()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if extract(minute from new.start_time) not in (0,30)
     or extract(second from new.start_time) <> 0 then
    raise exception 'Les réservations commencent uniquement à l’heure pile ou à la demi-heure.';
  end if;
  return new;
end;
$function$;

revoke all on function private.enforce_booking_half_hour_start() from public,anon,authenticated;

drop trigger if exists booking_requests_half_hour_guard on public.booking_requests;
create trigger booking_requests_half_hour_guard
before insert or update of start_time on public.booking_requests
for each row
execute function private.enforce_booking_half_hour_start();

comment on function private.enforce_booking_half_hour_start() is
  'Rejects private booking starts that are not exactly on :00 or :30.';
