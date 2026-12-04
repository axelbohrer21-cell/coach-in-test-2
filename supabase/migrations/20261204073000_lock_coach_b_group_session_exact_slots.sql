-- Lock all future Coach B group sessions to one of the 14 confirmed slots.
create or replace function private.validate_coach_b_group_session_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_email text;
  v_weekday integer;
begin
  if new.session_date < current_date then
    return new;
  end if;

  select lower(p.email) into v_email
  from public.profiles p
  where p.id = new.coach_id and p.role = 'coach' and p.archived_at is null;

  if v_email is distinct from 'coachb@gmail.com' then
    return new;
  end if;

  v_weekday := extract(isodow from new.session_date)::integer;

  if not exists (
    select 1
    from (values
      ('adultes'::text,1,time '18:00',time '19:30'),
      ('adultes',1,time '19:30',time '21:00'),
      ('adultes',2,time '12:15',time '13:45'),
      ('enfants',2,time '17:30',time '19:00'),
      ('adultes',2,time '19:00',time '20:30'),
      ('enfants',3,time '09:30',time '11:00'),
      ('enfants',3,time '11:00',time '12:30'),
      ('enfants',3,time '13:30',time '15:00'),
      ('enfants',3,time '15:00',time '16:30'),
      ('enfants',3,time '16:30',time '18:00'),
      ('adultes',3,time '18:00',time '19:30'),
      ('adultes',4,time '18:00',time '19:30'),
      ('adultes',6,time '09:30',time '11:00'),
      ('enfants',6,time '11:00',time '12:00')
    ) as allowed(audience,weekday,start_time,end_time)
    where allowed.audience = new.audience
      and allowed.weekday = v_weekday
      and allowed.start_time = new.start_time
      and allowed.end_time = new.end_time
  ) then
    raise exception 'Ce cours collectif ne correspond pas à un créneau exact du planning Coach B.';
  end if;

  return new;
end;
$function$;

drop trigger if exists validate_coach_b_group_session_schedule on public.group_sessions;
create trigger validate_coach_b_group_session_schedule
before insert or update on public.group_sessions
for each row execute function private.validate_coach_b_group_session_schedule();
