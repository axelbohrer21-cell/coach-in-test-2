-- Let existing player accounts choose a primary coach the first time they
-- open Messages. Keep an existing primary coach unchanged when switching later.

create or replace function public.activate_coach_player_conversation(p_coach_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player_id uuid := auth.uid();
begin
  if v_player_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_player_id and p.role = 'player' and p.archived_at is null
  ) then
    raise exception 'Action réservée à un joueur actif.';
  end if;

  if not exists (
    select 1 from public.profiles c
    where c.id = p_coach_id and c.role = 'coach' and c.archived_at is null
  ) then
    raise exception 'Coach indisponible.';
  end if;

  if not exists (
    select 1 from public.coach_players cp
    where cp.coach_id = p_coach_id and cp.player_id = v_player_id
  ) then
    raise exception 'Ce coach ne suit pas ce joueur.';
  end if;

  insert into public.coach_player_conversations(coach_id, player_id)
  values (p_coach_id, v_player_id)
  on conflict (coach_id, player_id) do nothing;

  update public.profiles
  set primary_coach_id = p_coach_id
  where id = v_player_id and primary_coach_id is null;
end;
$$;

revoke all on function public.activate_coach_player_conversation(uuid) from public;
grant execute on function public.activate_coach_player_conversation(uuid) to authenticated;
