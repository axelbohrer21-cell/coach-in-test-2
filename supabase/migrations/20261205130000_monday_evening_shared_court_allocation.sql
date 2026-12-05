-- Coach In: répartition exacte des terrains le lundi soir entre Axel et Margaux.
-- Le créneau d'Axel reste sur 2 terrains jusqu'à 18h, puis 1 terrain.
-- Margaux utilise 2 terrains de 18h à 21h : les 3 terrains sont donc occupés
-- ensemble de 18h à 21h, sans réservation particulière possible.

do $$
declare
  v_axel uuid;
  v_margaux uuid;
  v_axel_17_18 uuid;
  v_axel_18_21 uuid;
  v_margaux_18_21 uuid;
  v_shared_activity uuid := gen_random_uuid();
  v_axel_pre18_activity uuid := gen_random_uuid();
  v_axel_series_count integer;
begin
  create temporary table coach_in_monday_sessions_to_restore (
    id uuid primary key
  ) on commit drop;
  select p.id into v_axel
  from public.profiles p
  where p.role = 'coach' and p.archived_at is null and lower(p.first_name) = 'axel';

  select p.id into v_margaux
  from public.profiles p
  where p.role = 'coach' and p.archived_at is null and lower(p.first_name) = 'margaux';

  if v_axel is null or v_margaux is null then
    raise exception 'Coach Axel ou Margaux introuvable : répartition non appliquée.';
  end if;

  select count(*) into v_axel_series_count
  from public.group_course_series s
  where s.coach_id = v_axel
    and s.weekday = 1
    and s.start_time = time '17:00'
    and s.end_time = time '21:00'
    and s.active = true
    and s.title ilike 'Cours collectifs adultes%Lundi%';

  if v_axel_series_count <> 2 then
    raise exception 'Deux séries actives du lundi 17h–21h étaient attendues pour Axel (trouvé : %).', v_axel_series_count;
  end if;

  select s.id into v_axel_17_18
  from public.group_course_series s
  where s.coach_id = v_axel
    and s.weekday = 1
    and s.start_time = time '17:00'
    and s.end_time = time '21:00'
    and s.active = true
    and s.title ilike 'Cours collectifs adultes%Lundi%'
  order by s.title
  limit 1;

  select s.id into v_axel_18_21
  from public.group_course_series s
  where s.coach_id = v_axel
    and s.weekday = 1
    and s.start_time = time '17:00'
    and s.end_time = time '21:00'
    and s.active = true
    and s.title ilike 'Cours collectifs adultes%Lundi%'
    and s.id <> v_axel_17_18
  order by s.title
  limit 1;

  select s.id into v_margaux_18_21
  from public.group_course_series s
  where s.coach_id = v_margaux
    and s.weekday = 1
    and s.start_time = time '18:00'
    and s.end_time = time '21:00'
    and s.active = true
    and s.title ilike 'Cours collectifs adultes%Lundi%'
  order by s.created_at
  limit 1;

  if v_margaux_18_21 is null then
    raise exception 'Série du lundi 18h–21h de Margaux introuvable : répartition non appliquée.';
  end if;

  -- Capture uniquement les séances qui étaient réellement planifiées avant
  -- la migration. Les annulations antérieures (vacances, jours fériés, etc.)
  -- restent annulées et ne sont jamais réactivées.
  insert into coach_in_monday_sessions_to_restore(id)
  select g.id
  from public.group_sessions g
  where g.series_id in (v_axel_17_18, v_axel_18_21, v_margaux_18_21)
    and g.session_date >= current_date
    and g.status = 'scheduled'
    and public.is_private_lesson_date_allowed(g.session_date);

  -- Met les seules séances capturées en pause pour déplacer les blocs sans
  -- déclencher de faux conflits pendant la transition des horaires.
  update public.group_sessions
  set status = 'cancelled'
  where id in (select id from coach_in_monday_sessions_to_restore);

  update public.group_course_series
  set title = 'Cours collectifs adultes · Lundi · Axel · 17h–18h (2 terrains)',
      start_time = time '17:00',
      end_time = time '18:00',
      court_count = 2,
      shared_activity_id = v_axel_pre18_activity
  where id = v_axel_17_18;

  update public.group_course_series
  set title = 'Cours collectifs adultes · Lundi · Axel · 18h–21h (1 terrain)',
      start_time = time '18:00',
      end_time = time '21:00',
      court_count = 1,
      shared_activity_id = v_shared_activity
  where id = v_axel_18_21;

  update public.group_course_series
  set title = 'Cours collectifs adultes · Lundi · Margaux · 18h–21h (2 terrains)',
      court_count = 2,
      shared_activity_id = v_shared_activity
  where id = v_margaux_18_21;

  update public.group_sessions
  set title = 'Cours collectifs adultes · Axel · 17h–18h',
      start_time = time '17:00',
      end_time = time '18:00',
      court_count = 2,
      shared_activity_id = v_axel_pre18_activity,
      status = 'scheduled'
  where series_id = v_axel_17_18
    and id in (select id from coach_in_monday_sessions_to_restore)
    and status = 'cancelled';

  update public.group_sessions
  set title = 'Cours collectifs adultes · Axel · 18h–21h',
      start_time = time '18:00',
      end_time = time '21:00',
      court_count = 1,
      shared_activity_id = v_shared_activity,
      status = 'scheduled'
  where series_id = v_axel_18_21
    and id in (select id from coach_in_monday_sessions_to_restore)
    and status = 'cancelled';

  update public.group_sessions
  set title = 'Cours collectifs adultes · Margaux · 18h–21h',
      start_time = time '18:00',
      end_time = time '21:00',
      court_count = 2,
      shared_activity_id = v_shared_activity,
      status = 'scheduled'
  where series_id = v_margaux_18_21
    and id in (select id from coach_in_monday_sessions_to_restore)
    and status = 'cancelled';

  -- Synchronise explicitement la projection partagée utilisée par les plannings
  -- coach/joueur et par le contrôle anti-chevauchement des réservations.
  update public.shared_court_occupancy o
  set start_time = g.start_time,
      end_time = g.end_time,
      court_count = g.court_count,
      shared_activity_id = g.shared_activity_id,
      audience = g.audience,
      status = g.status
  from public.group_sessions g
  where o.source_kind = 'group_session'
    and o.source_id = g.id
    and g.series_id in (v_axel_17_18, v_axel_18_21, v_margaux_18_21)
    and g.session_date >= current_date;
end;
$$;
