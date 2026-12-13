-- Return only player identity and assigned color to players linked to each coach.
-- Keep privileged profile access in the private schema; expose only a guarded invoker wrapper.
create or replace function private.get_player_coach_schedule_labels(
  p_coach_ids uuid[],
  p_start_date date,
  p_end_date date
)
returns table (
  coach_id uuid,
  source_kind text,
  source_id uuid,
  player_id uuid,
  first_name text,
  last_name text,
  player_color text,
  duration_minutes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not public.is_player() then
    raise exception 'Connexion joueur requise.';
  end if;
  if p_coach_ids is null or cardinality(p_coach_ids) = 0
     or p_start_date is null or p_end_date is null
     or p_end_date < p_start_date
     or p_end_date > p_start_date + 366 then
    raise exception 'Période ou coach invalide.';
  end if;

  if exists (
    select 1
    from unnest(p_coach_ids) requested(coach_id)
    where not exists (
      select 1 from public.coach_players cp
      where cp.coach_id = requested.coach_id
        and cp.player_id = auth.uid()
    )
  ) then
    raise exception 'Accès planning non autorisé.';
  end if;

  return query
  select
    o.coach_id,
    o.source_kind,
    o.source_id,
    coalesce(b.player_id, t.player_id),
    p.first_name,
    p.last_name,
    p.player_color,
    coalesce(b.duration_minutes, t.duration_minutes,
      greatest(30, extract(epoch from (o.end_time - o.start_time))::integer / 60))::integer
  from public.shared_court_occupancy o
  left join public.booking_requests b
    on o.source_kind = 'booking' and b.id = o.source_id
  left join public.training_sessions t
    on o.source_kind = 'private_session' and t.id = o.source_id
  join public.profiles p
    on p.id = coalesce(b.player_id, t.player_id)
   and p.role = 'player'
   and p.archived_at is null
  where o.coach_id = any(p_coach_ids)
    and o.session_date between p_start_date and p_end_date
    and o.source_kind in ('booking','private_session')
    and lower(coalesce(o.status,'')) not in ('cancelled','canceled','rejected','annulé','annulee')
  order by o.session_date, o.start_time;
end;
$function$;

revoke all on function private.get_player_coach_schedule_labels(uuid[],date,date) from public;
grant execute on function private.get_player_coach_schedule_labels(uuid[],date,date) to authenticated;

create or replace function public.get_player_coach_schedule_labels(
  p_coach_ids uuid[],
  p_start_date date,
  p_end_date date
)
returns table (
  coach_id uuid,
  source_kind text,
  source_id uuid,
  player_id uuid,
  first_name text,
  last_name text,
  player_color text,
  duration_minutes integer
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select * from private.get_player_coach_schedule_labels(p_coach_ids,p_start_date,p_end_date);
$function$;

revoke all on function public.get_player_coach_schedule_labels(uuid[],date,date) from public;
grant execute on function public.get_player_coach_schedule_labels(uuid[],date,date) to authenticated;
