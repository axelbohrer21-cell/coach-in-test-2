-- Idempotent group-series creation for safe retries after uncertain network responses.
-- The request key is scoped to the authenticated coach and protected by RLS.
begin;

create table if not exists public.group_course_creation_requests (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  series_id uuid not null references public.group_course_series(id) on delete cascade,
  saved_count integer not null check (saved_count > 0),
  created_at timestamptz not null default now(),
  primary key (coach_id, request_id)
);

alter table public.group_course_creation_requests enable row level security;
alter table public.group_course_creation_requests force row level security;

drop policy if exists group_course_creation_requests_owner_all
  on public.group_course_creation_requests;
create policy group_course_creation_requests_owner_all
  on public.group_course_creation_requests
  for all to authenticated
  using (coach_id = (select auth.uid()) and private.is_coach())
  with check (coach_id = (select auth.uid()) and private.is_coach());

grant select, insert on public.group_course_creation_requests to authenticated;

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
  v_existing public.group_course_creation_requests;
  v_series public.group_course_series;
  v_saved_count integer := 0;
begin
  if v_coach_id is null then
    raise exception 'Session coach absente ou expirée. Reconnecte-toi puis réessaie.';
  end if;
  if p_request_id is null then
    raise exception 'Identifiant de tentative manquant. Recharge le formulaire puis réessaie.';
  end if;

  -- Serialize retries carrying the same idempotency key before checking or inserting.
  perform pg_advisory_xact_lock(
    hashtextextended(v_coach_id::text || ':' || p_request_id::text, 0)
  );

  select * into v_existing
  from public.group_course_creation_requests
  where coach_id = v_coach_id and request_id = p_request_id;

  if found then
    select * into v_series
    from public.group_course_series
    where id = v_existing.series_id and coach_id = v_coach_id;
    if not found then
      raise exception 'La tentative précédente est incohérente. Contacte le support avant de réessayer.';
    end if;
    return jsonb_build_object(
      'series', to_jsonb(v_series),
      'saved_count', v_existing.saved_count,
      'replayed', true
    );
  end if;

  if jsonb_typeof(p_series) is distinct from 'object' then
    raise exception 'Données de la série collective invalides.';
  end if;
  if jsonb_typeof(p_sessions) is distinct from 'array' then
    raise exception 'Liste des séances collectives invalide.';
  end if;
  if jsonb_array_length(p_sessions) = 0 then
    raise exception 'Aucune séance à enregistrer pour ce créneau.';
  end if;

  insert into public.group_course_series (
    coach_id, title, audience, weekday, start_time, end_time, court_number,
    target_sessions, theme, season_start, season_end, court_count
  ) values (
    v_coach_id,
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
  ) returning * into v_series;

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

  if v_saved_count <> jsonb_array_length(p_sessions) then
    raise exception 'Enregistrement incomplet des séances : %/% occurrences.',
      v_saved_count, jsonb_array_length(p_sessions);
  end if;

  insert into public.group_course_creation_requests (
    coach_id, request_id, series_id, saved_count
  ) values (
    v_coach_id, p_request_id, v_series.id, v_saved_count
  );

  return jsonb_build_object(
    'series', to_jsonb(v_series),
    'saved_count', v_saved_count,
    'replayed', false
  );
end;
$function$;

revoke all on function public.create_group_course_series_with_sessions(uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.create_group_course_series_with_sessions(uuid, jsonb, jsonb)
  to authenticated;

commit;
