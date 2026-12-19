-- Harden creation and updates of recurring group series in one transaction.
begin;

create or replace function public.create_group_course_series_with_sessions(
  p_request_id uuid,
  p_series jsonb,
  p_sessions jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_coach_id uuid := auth.uid();
  v_series public.group_course_series;
  v_saved_count integer := 0;
  v_expected_count integer := 0;
begin
  if v_coach_id is null then
    raise exception 'Session coach absente ou expirée. Reconnecte-toi puis réessaie.';
  end if;
  if p_request_id is null then
    raise exception 'Identifiant de tentative manquant. Recharge le formulaire puis réessaie.';
  end if;
  if jsonb_typeof(p_series) is distinct from 'object' then
    raise exception 'Données de la série invalides.';
  end if;
  if jsonb_typeof(p_sessions) is distinct from 'array' then
    raise exception 'Liste des séances invalide.';
  end if;
  v_expected_count := jsonb_array_length(p_sessions);
  if v_expected_count = 0 then
    raise exception 'Aucune séance à enregistrer pour ce créneau.';
  end if;
  if v_expected_count > 100 then
    raise exception 'Une série ne peut pas contenir plus de 100 occurrences.';
  end if;
  if nullif(btrim(p_series->>'title'),'') is null
     or p_series->>'audience' not in ('adultes','enfants')
     or (p_series->>'weekday')::integer not between 1 and 7
     or p_series->>'start_time' is null
     or p_series->>'end_time' is null
     or (p_series->>'start_time')::time < time '08:00'
     or (p_series->>'end_time')::time > time '22:00'
     or (p_series->>'end_time')::time <= (p_series->>'start_time')::time
     or p_series->>'season_start' is null
     or p_series->>'season_end' is null
     or (p_series->>'season_end')::date < (p_series->>'season_start')::date
     or p_series->>'target_sessions' is null
     or (p_series->>'target_sessions')::integer < 1
     or p_series->>'court_count' is null
     or (p_series->>'court_count')::smallint not between 1 and 4 then
    raise exception 'Les paramètres de la série collective sont incomplets ou invalides.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_sessions) as x(
      title text, theme text, session_date date, start_time time, end_time time,
      court_count smallint, audience text, status text
    )
    where x.session_date is null
       or x.session_date < (p_series->>'season_start')::date
       or x.session_date > (p_series->>'season_end')::date
       or extract(isodow from x.session_date)::integer <> (p_series->>'weekday')::integer
       or x.title is distinct from nullif(btrim(p_series->>'title'),'')
       or coalesce(x.theme,'') is distinct from coalesce(p_series->>'theme','')
       or x.start_time is distinct from (p_series->>'start_time')::time
       or x.end_time is distinct from (p_series->>'end_time')::time
       or coalesce(x.court_count,(p_series->>'court_count')::smallint) is distinct from (p_series->>'court_count')::smallint
       or x.audience is distinct from p_series->>'audience'
       or coalesce(x.status,'scheduled') is distinct from 'scheduled'
  ) then
    raise exception 'Une occurrence ne correspond pas exactement à la série collective demandée.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_sessions) as x(
      title text, theme text, session_date date, start_time time, end_time time,
      court_count smallint, audience text, status text
    )
    group by x.session_date
    having count(*) > 1
  ) then
    raise exception 'La liste contient plusieurs occurrences pour une même date.';
  end if;

  insert into public.group_course_series (
    coach_id, creation_request_id, title, audience, weekday, start_time, end_time, court_number,
    target_sessions, theme, season_start, season_end, court_count
  ) values (
    v_coach_id, p_request_id,
    nullif(btrim(p_series->>'title'), ''),
    p_series->>'audience',
    (p_series->>'weekday')::smallint,
    (p_series->>'start_time')::time,
    (p_series->>'end_time')::time,
    null,
    (p_series->>'target_sessions')::integer,
    coalesce(p_series->>'theme', ''),
    (p_series->>'season_start')::date,
    (p_series->>'season_end')::date,
    (p_series->>'court_count')::smallint
  )
  on conflict (coach_id, creation_request_id) where creation_request_id is not null
  do nothing
  returning * into v_series;

  if v_series.id is null then
    select * into v_series
    from public.group_course_series
    where coach_id = v_coach_id and creation_request_id = p_request_id;

    if not found then
      raise exception 'La tentative de création existe déjà mais sa série est introuvable.';
    end if;

    select count(*)::integer into v_saved_count
    from public.group_sessions
    where series_id = v_series.id and coach_id = v_coach_id;

    if v_saved_count <> v_expected_count
       or v_series.title is distinct from nullif(btrim(p_series->>'title'), '')
       or v_series.audience is distinct from p_series->>'audience'
       or v_series.weekday is distinct from (p_series->>'weekday')::smallint
       or v_series.start_time is distinct from (p_series->>'start_time')::time
       or v_series.end_time is distinct from (p_series->>'end_time')::time
       or v_series.target_sessions is distinct from (p_series->>'target_sessions')::integer
       or v_series.theme is distinct from coalesce(p_series->>'theme', '')
       or v_series.season_start is distinct from (p_series->>'season_start')::date
       or v_series.season_end is distinct from (p_series->>'season_end')::date
       or v_series.court_count is distinct from (p_series->>'court_count')::smallint
       or exists (
         select 1
         from jsonb_to_recordset(p_sessions) as x(
           title text, theme text, session_date date, start_time time, end_time time,
           court_count smallint, audience text, status text
         )
         where not exists (
           select 1 from public.group_sessions g
           where g.coach_id = v_coach_id
             and g.series_id = v_series.id
             and g.title = x.title
             and g.theme = coalesce(x.theme, '')
             and g.session_date = x.session_date
             and g.start_time = x.start_time
             and g.end_time = x.end_time
             and g.court_count = coalesce(x.court_count, v_series.court_count)
             and g.audience = x.audience
             and g.status = coalesce(x.status, 'scheduled')
         )
       ) then
      raise exception 'Cet identifiant de tentative a déjà été utilisé avec un contenu différent.';
    end if;

    return jsonb_build_object('series', to_jsonb(v_series), 'saved_count', v_saved_count);
  end if;

  insert into public.group_sessions (
    coach_id, series_id, title, theme, session_date, start_time, end_time,
    court_number, court_count, audience, status
  )
  select
    v_coach_id, v_series.id, x.title, coalesce(x.theme, ''), x.session_date,
    x.start_time, x.end_time, null, coalesce(x.court_count, v_series.court_count),
    x.audience, coalesce(x.status, 'scheduled')
  from jsonb_to_recordset(p_sessions) as x(
    title text, theme text, session_date date, start_time time, end_time time,
    court_count smallint, audience text, status text
  );
  get diagnostics v_saved_count = row_count;

  if v_saved_count <> v_expected_count then
    raise exception 'Enregistrement incomplet des séances : %/% occurrences.',
      v_saved_count, v_expected_count;
  end if;

  return jsonb_build_object('series', to_jsonb(v_series), 'saved_count', v_saved_count);
end;
$function$;


revoke all on function public.create_group_course_series_with_sessions(uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.create_group_course_series_with_sessions(uuid, jsonb, jsonb)
  to authenticated;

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

  if v_start_time < time '08:00' or v_end_time > time '22:00'
     or v_end_time <= v_start_time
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
