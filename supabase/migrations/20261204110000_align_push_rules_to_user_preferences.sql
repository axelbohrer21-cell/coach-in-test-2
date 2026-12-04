-- Align legacy evaluation notifications with the Progress preference and send 24h reminders only to players.

create or replace function public.filter_coach_in_app_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_enabled boolean := true;
  v_user_id uuid;
  v_column text;
begin
  if tg_table_name = 'player_notifications' then
    v_user_id := new.player_id;
  else
    v_user_id := new.coach_id;
  end if;

  v_column := case new.notification_type
    when 'booking_request' then 'booking_requests'
    when 'booking_decision' then 'booking_decisions'
    when 'booking_cancelled' then 'booking_changes'
    when 'booking_reminder' then 'reminders_24h'
    when 'new_message' then 'messages'
    when 'challenge_created' then 'progress'
    when 'challenge_completed' then 'progress'
    when 'achievement_unlocked' then 'progress'
    when 'evaluation_shared' then 'progress'
    when 'new_evaluation' then 'progress'
    when 'session_created' then 'session_changes'
    when 'session_updated' then 'session_changes'
    when 'session_cancelled' then 'session_changes'
    when 'club_news' then 'club_news'
    else null
  end;

  if v_column is not null then
    execute format(
      'select %I from public.notification_preferences where user_id = $1',
      v_column
    ) into v_enabled using v_user_id;
    v_enabled := coalesce(v_enabled, true);
  end if;

  if not coalesce(v_enabled, true) then
    return null;
  end if;

  return new;
end;
$function$;

create or replace function public.process_booking_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_booking record;
  v_sent integer := 0;
  v_player_enabled boolean;
  v_first_name text;
  v_when text;
begin
  for v_booking in
    select b.id,b.player_id,b.coach_id,b.session_date,b.start_time,b.duration_minutes,b.court_number
    from public.booking_requests b
    where b.status = 'accepted'
      and b.reminder_sent_at is null
      and ((b.session_date + b.start_time) at time zone 'Europe/Paris') > now()
      and ((b.session_date + b.start_time) at time zone 'Europe/Paris') <= now() + interval '24 hours'
    order by b.session_date,b.start_time
    for update skip locked
  loop
    select coalesce(np.reminders_24h,true) into v_player_enabled
    from public.notification_preferences np where np.user_id=v_booking.player_id;
    if not found then v_player_enabled := true; end if;

    select coalesce(nullif(trim(p.first_name),''),'') into v_first_name
    from public.profiles p where p.id=v_booking.player_id;
    v_when := pg_catalog.to_char(v_booking.session_date,'DD/MM/YYYY') || ' à ' ||
      pg_catalog.to_char(v_booking.start_time,'HH24:MI');

    if v_player_enabled then
      insert into public.player_notifications(
        player_id,coach_id,notification_type,title,body,target_path,source_id
      ) values (
        v_booking.player_id,v_booking.coach_id,'booking_reminder',
        case when v_first_name<>'' then v_first_name||', ton cours est demain !' else 'Ton cours est demain !' end,
        'Rendez-vous demain le '||v_when||' · durée : '||v_booking.duration_minutes||
          ' min · court '||coalesce(v_booking.court_number::text,'à confirmer')||'.',
        'bookings',v_booking.id
      )
      on conflict (player_id,notification_type,coach_id,source_id)
        where source_id is not null do nothing;
    end if;

    update public.booking_requests set reminder_sent_at=now() where id=v_booking.id;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$function$;
