-- Add non-identifying capacity metadata to the player's other-coach occupancy feed.
-- This allows the UI to distinguish a known multi-court collective from an unknown court assignment.

drop function if exists public.get_player_other_coach_occupancy(date,date);
drop function if exists private.get_player_other_coach_occupancy(date,date);

create function private.get_player_other_coach_occupancy(
  p_start_date date,
  p_end_date date
)
returns table(
  session_date date,
  start_time time without time zone,
  end_time time without time zone,
  court_number smallint,
  court_count smallint,
  source_kind text,
  status text
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_player uuid := auth.uid();
begin
  if v_player is null or not public.is_player() then
    raise exception 'Connexion joueur requise.';
  end if;
  if p_start_date is null or p_end_date is null
     or p_end_date < p_start_date
     or p_end_date > p_start_date + 366 then
    raise exception 'Période de consultation invalide.';
  end if;
  if not exists (
    select 1 from public.coach_players cp where cp.player_id = v_player
  ) then
    raise exception 'Aucun coach associé à ce compte.';
  end if;

  return query
  select o.session_date,o.start_time,o.end_time,o.court_number,o.court_count,o.source_kind,o.status
  from public.shared_court_occupancy o
  where o.session_date between p_start_date and p_end_date
    and not exists (
      select 1 from public.coach_players cp
      where cp.player_id = v_player and cp.coach_id = o.coach_id
    )
    and lower(o.status) not in ('cancelled','canceled','rejected','annulé','annulee')
  order by o.session_date,o.start_time;
end;
$function$;

grant usage on schema private to authenticated;
revoke all on function private.get_player_other_coach_occupancy(date,date) from public,anon,authenticated;
grant execute on function private.get_player_other_coach_occupancy(date,date) to authenticated;

create function public.get_player_other_coach_occupancy(
  p_start_date date,
  p_end_date date
)
returns table(
  session_date date,
  start_time time without time zone,
  end_time time without time zone,
  court_number smallint,
  court_count smallint,
  source_kind text,
  status text
)
language sql
stable
security invoker
set search_path to ''
as $function$
  select * from private.get_player_other_coach_occupancy(p_start_date,p_end_date);
$function$;

revoke all on function public.get_player_other_coach_occupancy(date,date) from public,anon,authenticated;
grant execute on function public.get_player_other_coach_occupancy(date,date) to authenticated;

comment on function public.get_player_other_coach_occupancy(date,date) is
  'Returns anonymized date/time/court/capacity occupancy for coaches not linked to the authenticated player; no coach or player identifiers are exposed.';
