-- Notify the linked player when a coach explicitly transfers a completed video analysis.
-- The trigger runs with a restricted search_path and writes only the recipient notification.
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
     and new.status = 'completed' then
    select nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), '')
      into coach_display_name
      from public.profiles p
     where p.id = new.coach_id;

    insert into public.player_notifications (
      player_id,
      coach_id,
      notification_type,
      title,
      body,
      target_path,
      source_id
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

drop trigger if exists coach_video_analysis_shared_notification
  on public.coach_video_analyses;

create trigger coach_video_analysis_shared_notification
after update of shared_with_player
on public.coach_video_analyses
for each row
when (old.shared_with_player is distinct from new.shared_with_player and new.shared_with_player is true)
execute function private.notify_player_video_analysis_shared();
