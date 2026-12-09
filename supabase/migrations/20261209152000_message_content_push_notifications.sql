-- Include a safe, readable preview of the actual message in Coach In push notifications.
-- Applies to both coach -> player and player -> coach messages.

create or replace function public.notify_coach_in_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_enabled boolean := true;
  v_sender_name text;
  v_preview text;
begin
  select nullif(
    pg_catalog.concat_ws(
      ' ',
      nullif(trim(p.first_name), ''),
      nullif(trim(p.last_name), '')
    ),
    ''
  )
  into v_sender_name
  from public.profiles p
  where p.id = new.sender_id;

  if new.sender_id = new.coach_id then
    v_sender_name := coalesce(v_sender_name, 'Ton coach');
  else
    v_sender_name := coalesce(v_sender_name, 'Un joueur');
  end if;

  v_preview := nullif(
    pg_catalog.regexp_replace(coalesce(new.body, ''), '[[:space:]]+', ' ', 'g'),
    ''
  );

  if v_preview is null then
    v_preview := case
      when coalesce(new.attachment_mime, '') like 'image/%' then '📷 Photo jointe'
      when coalesce(new.attachment_mime, '') like 'video/%' then '🎥 Vidéo jointe'
      when new.attachment_mime = 'application/pdf' then '📄 Document PDF joint'
      when coalesce(new.attachment_name, '') <> '' then '📎 ' || new.attachment_name
      else '📎 Pièce jointe'
    end;
  elsif coalesce(new.attachment_name, '') <> '' then
    v_preview := v_preview || ' · 📎 ' || new.attachment_name;
  end if;

  if pg_catalog.char_length(v_preview) > 180 then
    v_preview := pg_catalog.left(v_preview, 177) || '…';
  end if;

  if new.sender_id = new.coach_id then
    select coalesce(np.messages, true)
    into v_enabled
    from public.notification_preferences np
    where np.user_id = new.player_id;
    if not found then v_enabled := true; end if;

    if v_enabled then
      insert into public.player_notifications(
        player_id, coach_id, notification_type, title, body, target_path
      )
      values (
        new.player_id,
        new.coach_id,
        'new_message',
        'Nouveau message de ' || v_sender_name,
        v_preview,
        'messages'
      );
    end if;
  else
    select coalesce(np.messages, true)
    into v_enabled
    from public.notification_preferences np
    where np.user_id = new.coach_id;
    if not found then v_enabled := true; end if;

    if v_enabled then
      insert into public.coach_notifications(
        coach_id, player_id, notification_type, title, body, target_path
      )
      values (
        new.coach_id,
        new.player_id,
        'new_message',
        'Nouveau message de ' || v_sender_name,
        v_preview,
        'messages'
      );
    end if;
  end if;

  return new;
end;
$function$;
