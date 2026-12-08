-- Coach In: every player account is automatically linked to the two core coaches.
-- Coach A (Axel) and Coach B (Margaux) remain independent: this creates only
-- the access relationship. Coach-owned sessions, evaluations, notes and counters
-- continue to be scoped by their own coach_id / created_by.

create or replace function private.sync_player_to_core_coaches()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach_ids uuid[];
begin
  if new.role <> 'player' or new.archived_at is not null then
    return new;
  end if;

  -- Resolve only the two explicitly selected core coach accounts. If either
  -- name is ambiguous or missing, do not attach the player to an unintended coach.
  select array_agg(core.id order by core_name)
    into v_coach_ids
  from (
    select p.id, lower(btrim(p.first_name)) as core_name
    from public.profiles p
    where p.role = 'coach'
      and p.archived_at is null
      and lower(btrim(coalesce(p.first_name, ''))) in ('axel', 'margaux')
      and (
        select count(*)
        from public.profiles same_name
        where same_name.role = 'coach'
          and same_name.archived_at is null
          and lower(btrim(coalesce(same_name.first_name, ''))) = lower(btrim(coalesce(p.first_name, '')))
      ) = 1
  ) core;

  if coalesce(cardinality(v_coach_ids), 0) <> 2 then
    raise warning 'Coach In: automatic player linking skipped because Axel and Margaux could not both be resolved uniquely.';
    return new;
  end if;

  insert into public.coach_players (coach_id, player_id)
  select coach_id, new.id
  from unnest(v_coach_ids) as linked(coach_id)
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists trg_sync_player_to_core_coaches on public.profiles;
create trigger trg_sync_player_to_core_coaches
after insert or update of role, first_name, archived_at
on public.profiles
for each row
execute function private.sync_player_to_core_coaches();

-- Backfill every existing active player as well; safe to rerun.
insert into public.coach_players (coach_id, player_id)
select core.id, player.id
from public.profiles player
cross join public.profiles core
where player.role = 'player'
  and player.archived_at is null
  and core.role = 'coach'
  and core.archived_at is null
  and lower(btrim(coalesce(core.first_name, ''))) in ('axel', 'margaux')
  and (
    select count(*)
    from public.profiles same_name
    where same_name.role = 'coach'
      and same_name.archived_at is null
      and lower(btrim(coalesce(same_name.first_name, ''))) = lower(btrim(coalesce(core.first_name, '')))
  ) = 1
on conflict do nothing;
