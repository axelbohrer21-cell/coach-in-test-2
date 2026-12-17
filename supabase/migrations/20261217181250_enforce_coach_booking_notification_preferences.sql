-- Coach booking notifications are operationally critical and cannot be disabled
-- from the coach settings UI or by a direct write to notification_preferences.
create or replace function public.enforce_coach_booking_notification_preferences()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.profiles p
    where p.id = new.user_id
      and p.role = 'coach'
  ) then
    new.booking_requests := true;
    new.booking_decisions := true;
    new.booking_changes := true;
    new.reminders_24h := true;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_coach_booking_notification_preferences
  on public.notification_preferences;

create trigger enforce_coach_booking_notification_preferences
before insert or update on public.notification_preferences
for each row
execute function public.enforce_coach_booking_notification_preferences();

-- Trigger-only function: application roles must not invoke it directly.
revoke all on function public.enforce_coach_booking_notification_preferences()
  from public, anon, authenticated;
