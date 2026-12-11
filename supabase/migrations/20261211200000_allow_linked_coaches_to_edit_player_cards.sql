create or replace function public.update_linked_player_card_details(
  p_player_id uuid,
  p_fft_ranking text,
  p_favorite_stroke text,
  p_ambition text
)
returns public.player_profile_details
language plpgsql
security definer
set search_path = public, private, auth
as $$
declare
  updated_details public.player_profile_details;
begin
  if auth.uid() is null or not private.is_coach() then
    raise exception 'Seul un coach connecté peut modifier une carte joueur.';
  end if;

  if not exists (
    select 1
    from public.coach_players cp
    where cp.coach_id = auth.uid()
      and cp.player_id = p_player_id
  ) then
    raise exception 'Ce joueur ne fait pas partie de ton effectif.';
  end if;

  update public.profiles
  set fft_ranking = nullif(btrim(coalesce(p_fft_ranking, '')), '')
  where id = p_player_id
    and role = 'player'
    and archived_at is null;

  if not found then
    raise exception 'Joueur introuvable ou archivé.';
  end if;

  insert into public.player_profile_details (
    player_id, fft_ranking, favorite_stroke, ambition, updated_at
  )
  values (
    p_player_id,
    nullif(btrim(coalesce(p_fft_ranking, '')), ''),
    nullif(btrim(coalesce(p_favorite_stroke, '')), ''),
    nullif(btrim(coalesce(p_ambition, '')), ''),
    now()
  )
  on conflict (player_id) do update
  set fft_ranking = excluded.fft_ranking,
      favorite_stroke = excluded.favorite_stroke,
      ambition = excluded.ambition,
      updated_at = now()
  returning * into updated_details;

  return updated_details;
end;
$$;

revoke all on function public.update_linked_player_card_details(uuid, text, text, text) from public;
grant execute on function public.update_linked_player_card_details(uuid, text, text, text) to authenticated;
