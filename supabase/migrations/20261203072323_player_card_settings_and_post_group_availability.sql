-- One shared player card configuration, visible to the player and every linked coach.
create table if not exists public.player_card_settings (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  tier text null check (tier is null or tier in ('bronze','silver','gold','platinum')),
  overall_override smallint null check (overall_override is null or overall_override between 0 and 100),
  stats_override jsonb not null default '{}'::jsonb check (jsonb_typeof(stats_override) = 'object'),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);

alter table public.player_card_settings enable row level security;
grant select, insert, update on public.player_card_settings to authenticated;

drop policy if exists player_card_settings_select_linked on public.player_card_settings;
create policy player_card_settings_select_linked
on public.player_card_settings for select to authenticated
using (
  (private.is_player() and player_id = (select auth.uid()))
  or
  (private.is_coach() and exists (
    select 1 from public.coach_players cp
    where cp.player_id = player_card_settings.player_id
      and cp.coach_id = (select auth.uid())
  ))
);

drop policy if exists player_card_settings_insert_linked_coach on public.player_card_settings;
create policy player_card_settings_insert_linked_coach
on public.player_card_settings for insert to authenticated
with check (
  private.is_coach()
  and updated_by = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.player_id = player_card_settings.player_id
      and cp.coach_id = (select auth.uid())
  )
);

drop policy if exists player_card_settings_update_linked_coach on public.player_card_settings;
create policy player_card_settings_update_linked_coach
on public.player_card_settings for update to authenticated
using (
  private.is_coach()
  and exists (
    select 1 from public.coach_players cp
    where cp.player_id = player_card_settings.player_id
      and cp.coach_id = (select auth.uid())
  )
)
with check (
  private.is_coach()
  and updated_by = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.player_id = player_card_settings.player_id
      and cp.coach_id = (select auth.uid())
  )
);

comment on table public.player_card_settings is
  'Single shared player card configuration. Linked coaches may edit; the player and all linked coaches may read.';

-- Publish post-collective intervals for private lessons. The collective overlap
-- guard remains authoritative and still prevents booking during group courses.
do $migration$
declare
  v_gap record;
  v_existing record;
begin
  for v_gap in
    with intervals as (
      select distinct coach_id, weekday, start_time, end_time
      from public.group_course_series
      where active = true
        and start_time < time '22:00'
        and end_time > time '08:00'
    ),
    with_previous as (
      select *,
        max(end_time) over (
          partition by coach_id, weekday
          order by start_time, end_time
          rows between unbounded preceding and 1 preceding
        ) as prior_end
      from intervals
    ),
    marked as (
      select *,
        sum(case when prior_end is null or start_time > prior_end then 1 else 0 end)
          over (partition by coach_id, weekday order by start_time, end_time) as island
      from with_previous
    ),
    merged as (
      select coach_id, weekday, min(start_time) as start_time, max(end_time) as end_time
      from marked
      group by coach_id, weekday, island
    ),
    ordered as (
      select *,
        least(coalesce(lead(start_time) over (partition by coach_id, weekday order by start_time), time '22:00'), time '22:00') as next_start
      from merged
    )
    select coach_id, weekday, end_time as start_time, next_start as end_time
    from ordered
    where end_time < next_start
      and end_time < time '22:00'
      and next_start > time '08:00'
    order by coach_id, weekday, start_time
  loop
    select id, start_time, end_time into v_existing
    from public.coach_weekly_availability
    where coach_id = v_gap.coach_id
      and weekday = v_gap.weekday
      and active = true
      and court_number is null
      and start_time <= v_gap.start_time
      and end_time >= v_gap.start_time
      and end_time < v_gap.end_time
    order by end_time desc
    limit 1;

    if found then
      update public.coach_weekly_availability
      set end_time = v_gap.end_time, updated_at = now()
      where id = v_existing.id;
    elsif not exists (
      select 1 from public.coach_weekly_availability a
      where a.coach_id = v_gap.coach_id
        and a.weekday = v_gap.weekday
        and a.active = true
        and a.court_number is null
        and a.start_time <= v_gap.start_time
        and a.end_time >= v_gap.end_time
    ) then
      insert into public.coach_weekly_availability(coach_id, weekday, start_time, end_time, court_number, active)
      values(v_gap.coach_id, v_gap.weekday, v_gap.start_time, v_gap.end_time, null, true);
    end if;
  end loop;
end;
$migration$;

-- Realtime keeps all linked accounts in sync with the canonical card settings.
do $realtime$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'player_card_settings'
     ) then
    alter publication supabase_realtime add table public.player_card_settings;
  end if;
end;
$realtime$;
