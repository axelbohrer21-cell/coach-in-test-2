-- Coach B (Margaux): remplace les blocs larges par les 14 créneaux exacts.
-- Les séances passées sont conservées ; seules les séances futures sont réalignées.
-- Les créneaux, compteurs et réservations restent strictement propres à chaque coach.

do $$
declare
  v_coach_id uuid;
  v_updated integer;
begin
  select id into v_coach_id
  from public.profiles
  where lower(email) = 'coachb@gmail.com'
    and role = 'coach'
    and archived_at is null
  limit 1;

  if v_coach_id is null then
    raise exception 'Coach B introuvable : migration annulée sans modifier les plannings.';
  end if;

  update public.group_course_series s
  set title = d.title,
      audience = d.audience,
      weekday = d.weekday,
      start_time = d.start_time,
      end_time = d.end_time,
      target_sessions = d.target_sessions,
      season_start = d.season_start,
      season_end = date '2027-06-20',
      theme = 'Cours collectif',
      active = true
  from (values
    ('Cours collectifs adultes · Lundi · 18h00–19h30','adultes'::text,1::smallint,time '18:00',time '19:30',28,'adultes'::text,1::smallint,time '18:00',time '21:00',date '2026-09-14'),
    ('Cours collectifs adultes · Mardi · 12h15–13h45','adultes',2,time '12:15',time '13:45',28,'adultes',2,time '12:15',time '13:45',date '2026-09-14'),
    ('Cours collectifs enfants · Mardi · 17h30–19h00','enfants',2,time '17:30',time '19:00',30,'adultes',2,time '17:30',time '19:00',date '2026-12-08'),
    ('Cours collectifs adultes · Mardi · 19h00–20h30','adultes',2,time '19:00',time '20:30',28,'adultes',2,time '19:00',time '20:30',date '2026-09-14'),
    ('Cours collectifs enfants · Mercredi · 9h30–11h00','enfants',3,time '09:30',time '11:00',30,'enfants',3,time '09:30',time '18:00',date '2026-09-14'),
    ('Cours collectifs adultes · Mercredi · 18h00–19h30','adultes',3,time '18:00',time '19:30',28,'adultes',3,time '18:00',time '19:30',date '2026-09-14'),
    ('Cours collectifs adultes · Jeudi · 18h00–19h30','adultes',4,time '18:00',time '19:30',28,'adultes',4,time '18:00',time '19:30',date '2026-09-14'),
    ('Cours collectifs enfants · Samedi · 11h00–12h00','enfants',6,time '11:00',time '12:00',30,'enfants',6,time '09:30',time '13:30',date '2026-09-14')
  ) as d(title,audience,weekday,start_time,end_time,target_sessions,old_audience,old_weekday,old_start_time,old_end_time,season_start)
  where s.coach_id = v_coach_id
    and s.audience = d.old_audience
    and s.weekday = d.old_weekday
    and s.start_time = d.old_start_time
    and s.end_time = d.old_end_time;

  get diagnostics v_updated = row_count;
  if v_updated <> 8 then
    raise exception 'Migration Coach B interrompue : 8 séries historiques attendues, % modifiées.', v_updated;
  end if;

  -- Met à jour les occurrences futures existantes sans toucher aux séances passées.
  update public.group_sessions g
  set title = s.title,
      theme = s.theme,
      start_time = s.start_time,
      end_time = s.end_time,
      audience = s.audience,
      court_count = s.court_count,
      shared_activity_id = s.shared_activity_id
  from public.group_course_series s
  where g.series_id = s.id
    and g.coach_id = v_coach_id
    and s.coach_id = v_coach_id
    and g.session_date >= current_date;

  -- Ajoute les six créneaux qui n'existaient pas encore comme séries autonomes.
  insert into public.group_course_series
    (coach_id,title,audience,weekday,start_time,end_time,court_number,target_sessions,theme,season_start,season_end,active)
  select
    v_coach_id,d.title,d.audience,d.weekday,d.start_time,d.end_time,null,
    d.target_sessions,'Cours collectif',d.season_start,date '2027-06-20',true
  from (values
    ('Cours collectifs adultes · Lundi · 19h30–21h00','adultes'::text,1::smallint,time '19:30',time '21:00',28,date '2026-09-14'),
    ('Cours collectifs enfants · Mercredi · 11h00–12h30','enfants',3,time '11:00',time '12:30',30,date '2026-09-14'),
    ('Cours collectifs enfants · Mercredi · 13h30–15h00','enfants',3,time '13:30',time '15:00',30,date '2026-09-14'),
    ('Cours collectifs enfants · Mercredi · 15h00–16h30','enfants',3,time '15:00',time '16:30',30,date '2026-09-14'),
    ('Cours collectifs enfants · Mercredi · 16h30–18h00','enfants',3,time '16:30',time '18:00',30,date '2026-09-14'),
    ('Cours collectifs adultes · Samedi · 9h30–11h00','adultes',6,time '09:30',time '11:00',28,date '2026-12-05')
  ) as d(title,audience,weekday,start_time,end_time,target_sessions,season_start)
  where not exists (
    select 1
    from public.group_course_series existing
    where existing.coach_id = v_coach_id
      and existing.audience = d.audience
      and existing.weekday = d.weekday
      and existing.start_time = d.start_time
      and existing.end_time = d.end_time
  );

  -- Génère les occurrences futures manquantes pour les 14 séries.
  -- Les cours enfants restent possibles le premier samedi des vacances Zone B.
  insert into public.group_sessions
    (coach_id,series_id,title,theme,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,status)
  select
    s.coach_id,s.id,s.title,coalesce(nullif(s.theme,''),'Cours collectif'),
    dates.session_date,s.start_time,s.end_time,null,s.court_count,s.shared_activity_id,
    s.audience,'scheduled'
  from public.group_course_series s
  cross join lateral (
    select d::date as session_date
    from generate_series(
      greatest(s.season_start,current_date)::timestamp,
      s.season_end::timestamp,
      interval '1 day'
    ) d
  ) dates
  where s.coach_id = v_coach_id
    and s.active = true
    and extract(isodow from dates.session_date)::integer = s.weekday
    and (
      dates.session_date not between date '2026-10-17' and date '2026-11-01'
      and dates.session_date not between date '2026-12-19' and date '2027-01-03'
      and dates.session_date not between date '2027-02-20' and date '2027-03-07'
      and dates.session_date not between date '2027-04-17' and date '2027-05-02'
      or (
        s.audience = 'enfants'
        and s.weekday = 6
        and dates.session_date in (date '2026-10-17',date '2026-12-19',date '2027-02-20',date '2027-04-17')
      )
    )
    and (
      s.audience = 'enfants'
      or dates.session_date not in (
        date '2026-11-01',date '2026-11-11',date '2026-12-25',date '2027-01-01',
        date '2027-03-29',date '2027-05-01',date '2027-05-06',date '2027-05-08',date '2027-05-17'
      )
      or dates.session_date = date '2027-05-08'
    )
    and not exists (
      select 1 from public.group_sessions existing
      where existing.series_id = s.id
        and existing.session_date = dates.session_date
    );
end
$$;
