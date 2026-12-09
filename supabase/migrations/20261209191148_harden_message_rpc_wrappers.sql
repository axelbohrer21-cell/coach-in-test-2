-- Keep privileged message/conversation mutations behind private SECURITY DEFINER
-- implementations, with only SECURITY INVOKER wrappers exposed through public RPC.
create or replace function private.activate_coach_player_conversation(p_coach_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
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
$function$;

create or replace function private.mark_coach_in_message_read(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_message public.coach_player_messages%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Connexion requise.';
  end if;

  select * into v_message
  from public.coach_player_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'Message introuvable.';
  end if;

  if auth.uid() = v_message.sender_id then
    raise exception 'Seul le destinataire peut marquer ce message comme lu.';
  end if;

  if auth.uid() = v_message.coach_id and not public.is_coach() then
    raise exception 'Accès refusé.';
  end if;

  if auth.uid() = v_message.player_id and (
    not public.is_player()
    or not exists (
      select 1 from public.profiles c
      where c.id = v_message.coach_id and c.role = 'coach' and c.archived_at is null
    )
  ) then
    raise exception 'Accès refusé.';
  end if;

  if auth.uid() not in (v_message.coach_id, v_message.player_id) then
    raise exception 'Accès refusé.';
  end if;

  if not exists (
    select 1 from public.coach_players cp
    where cp.coach_id = v_message.coach_id and cp.player_id = v_message.player_id
  ) then
    raise exception 'Cette conversation n’est plus active.';
  end if;

  if not exists (
    select 1 from public.coach_player_conversations cpc
    where cpc.coach_id = v_message.coach_id and cpc.player_id = v_message.player_id
  ) then
    raise exception 'Cette conversation n’est pas activée.';
  end if;

  update public.coach_player_messages
  set read_at = coalesce(read_at, now())
  where id = p_message_id;
end;
$function$;

revoke all on function private.activate_coach_player_conversation(uuid) from public, anon, authenticated;
revoke all on function private.mark_coach_in_message_read(uuid) from public, anon, authenticated;
grant execute on function private.activate_coach_player_conversation(uuid) to authenticated;
grant execute on function private.mark_coach_in_message_read(uuid) to authenticated;

create or replace function public.activate_coach_player_conversation(p_coach_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.activate_coach_player_conversation(p_coach_id);
$function$;

create or replace function public.mark_coach_in_message_read(p_message_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.mark_coach_in_message_read(p_message_id);
$function$;

revoke all on function public.activate_coach_player_conversation(uuid) from public, anon, authenticated;
revoke all on function public.mark_coach_in_message_read(uuid) from public, anon, authenticated;
grant execute on function public.activate_coach_player_conversation(uuid) to authenticated;
grant execute on function public.mark_coach_in_message_read(uuid) to authenticated;

notify pgrst, 'reload schema';
