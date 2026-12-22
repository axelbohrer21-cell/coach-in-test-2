-- Club event notifications: include the complete event period and react to end-date changes.
create or replace function public.notify_players_club_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_start text;
  v_end text;
  v_period text;
begin
  if not coalesce(new.published, false) then
    return new;
  end if;

  if tg_op = 'UPDATE'
    and old.title is not distinct from new.title
    and old.description is not distinct from new.description
    and old.starts_at is not distinct from new.starts_at
    and old.ends_at is not distinct from new.ends_at
    and old.location is not distinct from new.location
    and old.signup_url is not distinct from new.signup_url
    and old.published is not distinct from new.published then
    return new;
  end if;

  v_title := case
    when tg_op = 'INSERT' or not coalesce(old.published, false)
      then 'Nouvel événement du club'
    else 'Événement du club mis à jour'
  end;

  v_start := pg_catalog.to_char(new.starts_at at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24:MI');
  if new.ends_at is null then
    v_period := v_start;
  else
    v_end := pg_catalog.to_char(new.ends_at at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24:MI');
    if (new.starts_at at time zone 'Europe/Paris')::date = (new.ends_at at time zone 'Europe/Paris')::date then
      v_period := v_start || ' – ' || pg_catalog.to_char(new.ends_at at time zone 'Europe/Paris', 'HH24:MI');
    else
      v_period := 'Du ' || v_start || ' au ' || v_end;
    end if;
  end if;

  insert into public.player_notifications(
    player_id, coach_id, notification_type, title, body, target_path, source_id
  )
  select
    cp.player_id,
    new.created_by,
    'club_news',
    coalesce(nullif(trim(p.first_name), ''), '') ||
      case when coalesce(nullif(trim(p.first_name), ''), '') <> '' then ', ' else '' end ||
      v_title,
    '« ' || new.title || ' » · ' || v_period ||
      case when coalesce(new.location, '') <> '' then ' · ' || new.location else '' end ||
      case when coalesce(new.description, '') <> '' then E'\\n' || left(new.description, 350) else '' end,
    'club',
    new.id
  from public.coach_players cp
  join public.profiles p on p.id = cp.player_id and p.role = 'player'
  where cp.coach_id = new.created_by
  on conflict (player_id, notification_type, coach_id, source_id)
    where source_id is not null
    do update set
      title = excluded.title,
      body = excluded.body,
      created_at = now(),
      read_at = null;

  return new;
end;
$function$;

drop trigger if exists coach_in_club_event_notification on public.club_events;
create trigger coach_in_club_event_notification
after insert or update of title, description, starts_at, ends_at, location, signup_url, published
on public.club_events
for each row execute function public.notify_players_club_event();

revoke all on function public.notify_players_club_event() from public, anon, authenticated;
