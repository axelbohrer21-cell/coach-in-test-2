-- Avoid sending a second video notification when the coach uses the existing
-- "validate and send to player report" workflow, which sends its own notification.
create or replace function private.notify_player_video_analysis_shared()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  coach_display_name text;
begin
  if new.shared_with_player is true
     and coalesce(old.shared_with_player, false) is false
     and new.status = 'completed'
     and (new.analysis_result->'coach_validation'->>'evaluation_id') is null then
    select nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), '')
      into coach_display_name
      from public.profiles p
     where p.id = new.coach_id;

    insert into public.player_notifications (
      player_id, coach_id, notification_type, title, body, target_path, source_id
    )
    values (
      new.player_id,
      new.coach_id,
      'video_analysis_shared',
      'Nouvelle analyse vidéo',
      coalesce(coach_display_name, 'Ton coach') || ' t’a transféré l’analyse « ' || new.title || ' ».',
      'videos',
      new.id
    );
  end if;
  return new;
end;
$function$;