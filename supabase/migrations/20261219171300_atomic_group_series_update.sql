-- Update a recurring group series and its future scheduled occurrences atomically.
-- The audience and weekday are immutable for an existing series; create a new series to change them.
begin;

create or replace function public.update_group_course_series_with_sessions(
  p_series_id uuid,
  p_series jsonb,
  p_excluded_dates date[] default array[]::date[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_coach_id uuid := auth.uid();
  v_series public.group_course_series;
  v_updated_count integer := 0;
  v_start_time time;
  v_end_time time;
  v_target integer;
  v_court_count smallint;
  v_season_start date;
  v_season_end date;
begin
  if v_coach_id is null then
    raise exception 'Session coach absente ou expirée. Reconnecte-toi puis réessaie.';
  end if;
  if p_series_id is null or jsonb_typeof(p_series) is distinct from 'object' then
    raise exception 'Données de modification du créneau collectif invalides.';
  end if;

  select * into v_series
  from public.group_course_series
  where id = p_series_id and coach_id = v_coach_id and active is distinct from false
  for update;

  if not found then
    raise exception 'Ce créneau collectif est introuvable ou ne t’appartient pas.';
  end if;

  if p_series->>'audience' is distinct from v_series.audience
     or (p_series->>'weekday')::smallint is distinct from v_series.weekday then
    raise exception 'Le public et le jour d’une série existante sont verrouillés. Crée un nouveau créneau pour les modifier.';
  end if;

  if nullif(btrim(p_series->>'title'),'') is null
     or p_series->>'start_time' is null
     or p_series->>'end_time' is null
     or (p_series->>'target_sessions')::integer < 1 then
    raise exception 'Le nom, les horaires et l’objectif annuel sont obligatoires.';
  end if;

  v_start_time := (p_series->>'start_time')::time;
  v_end_time := (p_series->>'end_time')::time;
  v_target := (p_series->>'target_sessions')::integer;
  v_court_count := coalesce(nullif(p_series->>'court_count','')::smallint,v_series.court_count);
  v_season_start := coalesce(nullif(p_series->>'season_start','')::date,v_series.season_start);
  v_season_end := coalesce(nullif(p_series->>'season_end','')::date,v_series.season_end);

  if v_end_time <= v_start_time
     or v_court_count not between 1 and 4
     or v_season_start > v_season_end then
    raise exception 'Les nouveaux paramètres du créneau collectif sont invalides.';
  end if;

  update public.group_course_series
  set title = nullif(btrim(p_series->>'title'),''),
      start_time = v_start_time,
      end_time = v_end_time,
      target_sessions = v_target,
      theme = coalesce(p_series->>'theme',''),
      court_count = v_court_count,
      season_start = v_season_start,
      season_end = v_season_end
  where id = v_series.id and coach_id = v_coach_id
  returning * into v_series;

  update public.group_sessions
  set title = v_series.title,
      theme = v_series.theme,
      start_time = v_series.start_time,
      end_time = v_series.end_time,
      court_count = v_series.court_count
  where series_id = v_series.id
    and coach_id = v_coach_id
    and status = 'scheduled'
    and session_date >= (now() at time zone 'Europe/Paris')::date
    and not (session_date = any(coalesce(p_excluded_dates,array[]::date[])));

  get diagnostics v_updated_count = row_count;

  return jsonb_build_object(
    'series_updated', true,
    'future_sessions_updated', true,
    'future_session_count', v_updated_count
  );
end;
$function$;

revoke all on function public.update_group_course_series_with_sessions(uuid, jsonb, date[])
  from public, anon;
grant execute on function public.update_group_course_series_with_sessions(uuid, jsonb, date[])
  to authenticated;

commit;
