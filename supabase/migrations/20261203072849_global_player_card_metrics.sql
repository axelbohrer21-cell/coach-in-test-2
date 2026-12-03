-- Keep automatic player-card metrics global even though each coach's follow-up remains private.
alter table public.player_card_settings
  add column if not exists automatic_tier text null
    check (automatic_tier is null or automatic_tier in ('bronze','silver','gold','platinum')),
  add column if not exists automatic_overall smallint null
    check (automatic_overall is null or automatic_overall between 0 and 100),
  add column if not exists automatic_stats jsonb not null default '{}'::jsonb
    check (jsonb_typeof(automatic_stats) = 'object');

-- The app may edit only the manual overrides. Automatic values are trigger-owned.
revoke insert, update on table public.player_card_settings from authenticated;
grant select on table public.player_card_settings to authenticated;
grant insert (player_id, tier, overall_override, stats_override, updated_by, updated_at)
  on table public.player_card_settings to authenticated;
grant update (player_id, tier, overall_override, stats_override, updated_by, updated_at)
  on table public.player_card_settings to authenticated;

create or replace function private.refresh_player_card_metrics(p_player_id uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_best numeric;
  v_overall smallint;
  v_tier text;
  v_stats jsonb;
  v_latest public.evaluations%rowtype;
begin
  if p_player_id is null or p_actor is null then
    return;
  end if;

  select max(coalesce(axis_average, fallback_score))
    into v_best
  from (
    select e.id,
      avg(axis_values.score) filter (where axis_values.score is not null) as axis_average,
      max(case when e.score between 0 and 20 then e.score end) as fallback_score
    from public.evaluations e
    cross join lateral (values
      (case when e.technical_score between 0 and 20 then e.technical_score end),
      (case when e.tactical_score between 0 and 20 then e.tactical_score end),
      (case when e.physical_score between 0 and 20 then e.physical_score end),
      (case when e.mental_score between 0 and 20 then e.mental_score end)
    ) as axis_values(score)
    where e.player_id = p_player_id
    group by e.id
  ) report_scores;

  v_overall := case when v_best is null then null else round(v_best * 5)::smallint end;
  v_tier := case
    when v_overall is null or v_overall < 55 then 'bronze'
    when v_overall < 70 then 'silver'
    when v_overall < 85 then 'gold'
    else 'platinum'
  end;

  select e.* into v_latest
  from public.evaluations e
  where e.player_id = p_player_id
  order by e.evaluated_at desc, e.created_at desc
  limit 1;

  v_stats := jsonb_strip_nulls(jsonb_build_object(
    'tec', case when v_latest.technical_score between 0 and 20 then round(v_latest.technical_score * 5)::integer end,
    'tac', case when v_latest.tactical_score between 0 and 20 then round(v_latest.tactical_score * 5)::integer end,
    'phy', case when v_latest.physical_score between 0 and 20 then round(v_latest.physical_score * 5)::integer end,
    'men', case when v_latest.mental_score between 0 and 20 then round(v_latest.mental_score * 5)::integer end
  ));

  insert into public.player_card_settings (
    player_id, automatic_tier, automatic_overall, automatic_stats, updated_by, updated_at
  ) values (
    p_player_id, v_tier, v_overall, coalesce(v_stats, '{}'::jsonb), p_actor, now()
  )
  on conflict (player_id) do update
    set automatic_tier = excluded.automatic_tier,
        automatic_overall = excluded.automatic_overall,
        automatic_stats = excluded.automatic_stats;
end;
$function$;

create or replace function private.sync_player_card_metrics()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    perform private.refresh_player_card_metrics(old.player_id, old.created_by);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.player_id is distinct from new.player_id then
    perform private.refresh_player_card_metrics(old.player_id, old.created_by);
  end if;

  perform private.refresh_player_card_metrics(new.player_id, new.created_by);
  return new;
end;
$function$;

revoke all on function private.refresh_player_card_metrics(uuid, uuid) from public, anon, authenticated;
revoke all on function private.sync_player_card_metrics() from public, anon, authenticated;

drop trigger if exists sync_player_card_metrics on public.evaluations;
create trigger sync_player_card_metrics
after insert or update or delete on public.evaluations
for each row execute function private.sync_player_card_metrics();

-- Backfill one canonical set of metrics for every player who already has a bilan.
do $backfill$
declare
  v_player record;
begin
  for v_player in
    select distinct on (player_id) player_id, created_by
    from public.evaluations
    order by player_id, evaluated_at desc, created_at desc
  loop
    perform private.refresh_player_card_metrics(v_player.player_id, v_player.created_by);
  end loop;
end;
$backfill$;
