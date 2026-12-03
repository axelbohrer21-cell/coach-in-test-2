-- Use the profile's shared card tier/rating as the one manual source of truth.
-- Keep card statistics and global automatic metrics in player_card_settings.
revoke insert, update on table public.player_card_settings from authenticated;
revoke insert (player_id, tier, overall_override, stats_override, updated_by, updated_at)
  on table public.player_card_settings from authenticated;
revoke update (player_id, tier, overall_override, stats_override, updated_by, updated_at)
  on table public.player_card_settings from authenticated;
grant select on table public.player_card_settings to authenticated;

create or replace function public.save_player_card_settings(
  p_player_id uuid,
  p_tier text,
  p_overall smallint,
  p_stats jsonb
)
returns public.player_card_settings
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row public.player_card_settings;
begin
  if auth.uid() is null or not private.is_coach() then
    raise exception 'Coach access required' using errcode = '42501';
  end if;

  if p_tier is not null and p_tier not in ('bronze','silver','gold','platinum') then
    raise exception 'Invalid player card tier' using errcode = '22023';
  end if;

  if p_overall is not null and p_overall not between 0 and 100 then
    raise exception 'Player card rating must be between 0 and 100' using errcode = '22023';
  end if;

  if p_stats is null or jsonb_typeof(p_stats) <> 'object' then
    raise exception 'Player card stats must be a JSON object' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_each(p_stats) item
    where item.key not in ('tec','tac','phy','men')
       or jsonb_typeof(item.value) <> 'number'
  ) or exists (
    select 1 from jsonb_each(p_stats) item
    where jsonb_typeof(item.value) = 'number'
      and case when jsonb_typeof(item.value) = 'number'
        then (item.value #>> '{}')::numeric not between 0 and 100
        else false end
  ) then
    raise exception 'Player card stats must use TEC/TAC/PHY/MEN values from 0 to 100' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.coach_players cp
    where cp.coach_id = auth.uid()
      and cp.player_id = p_player_id
  ) then
    raise exception 'This player is not linked to this coach' using errcode = '42501';
  end if;

  update public.profiles
  set player_card_tier = p_tier,
      player_card_rating = p_overall
  where id = p_player_id
    and role = 'player'
    and archived_at is null;

  if not found then
    raise exception 'Player profile not found or inactive' using errcode = 'P0002';
  end if;

  insert into public.player_card_settings (player_id, stats_override, updated_by, updated_at)
  values (p_player_id, p_stats, auth.uid(), now())
  on conflict (player_id) do update
    set stats_override = excluded.stats_override,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
  returning * into v_row;

  return v_row;
end;
$function$;

revoke all on function public.save_player_card_settings(uuid, text, smallint, jsonb) from public, anon, authenticated;
grant execute on function public.save_player_card_settings(uuid, text, smallint, jsonb) to authenticated;

comment on function public.save_player_card_settings(uuid, text, smallint, jsonb) is
  'Atomically saves a coach-controlled global player-card tier/rating and manual stats for one linked player.';
