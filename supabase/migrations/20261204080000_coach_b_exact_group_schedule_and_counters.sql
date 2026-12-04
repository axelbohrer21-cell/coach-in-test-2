-- Extend the schedule-date guard only for Coach B's explicitly confirmed windows.
create or replace function public.guard_coach_in_schedule_dates()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_day integer;
  v_stage boolean := false;
  v_vacation_saturday boolean := false;
  v_coach_b_id uuid;
  v_is_coach_b boolean := false;
  v_coach_b_vacation_saturday boolean := false;
begin
  if tg_table_name in ('training_sessions','booking_requests') then
    if not public.is_private_lesson_date_allowed(new.session_date) then
      raise exception 'Les cours particuliers sont suspendus le dimanche, pendant les vacances scolaires et les jours fériés (sauf le 8 mai).';
    end if;
  elsif tg_table_name='group_sessions' then
    if new.session_date between date '2026-09-14' and date '2027-06-20'
       and coalesce(new.status,'scheduled') <> 'cancelled' then
      v_day := extract(isodow from new.session_date)::integer;
      select id into v_coach_b_id
      from public.profiles
      where lower(email)='coachb@gmail.com' and role='coach' and archived_at is null
      limit 1;
      v_is_coach_b := new.coach_id = v_coach_b_id;

      v_stage := new.audience='enfants'
        and new.theme='Stage enfants'
        and public.is_zone_b_school_holiday(new.session_date)
        and v_day between 1 and 5
        and new.start_time=time '09:30'
        and new.end_time=time '16:30'
        and new.court_number between 1 and 3;

      v_coach_b_vacation_saturday :=
        v_is_coach_b
        and new.audience='enfants'
        and new.session_date in (date '2026-10-17',date '2026-12-19',date '2027-02-20',date '2027-04-17')
        and v_day=6
        and new.start_time=time '11:00'
        and new.end_time=time '12:00'
        and new.court_number is null;

      v_vacation_saturday :=
        (new.audience='enfants'
         and new.session_date in (date '2026-10-17',date '2026-12-19',date '2027-02-20',date '2027-04-17')
         and v_day=6
         and new.start_time=time '09:30'
         and new.end_time=time '14:30'
         and new.court_number between 1 and 3)
        or v_coach_b_vacation_saturday;

      if new.session_date in (date '2026-11-02',date '2026-11-12') then
        raise exception 'Tous les cours collectifs sont annulés à cette date.';
      end if;

      if public.is_zone_b_school_holiday(new.session_date) and not (v_stage or v_vacation_saturday) then
        raise exception 'Aucun cours collectif hebdomadaire pendant les vacances scolaires Zone B.';
      end if;

      if new.audience='adultes' then
        if v_is_coach_b then
          if not exists (
            select 1
            from (values
              (1,time '18:00',time '19:30'),
              (1,time '19:30',time '21:00'),
              (2,time '12:15',time '13:45'),
              (2,time '19:00',time '20:30'),
              (3,time '18:00',time '19:30'),
              (4,time '18:00',time '19:30'),
              (6,time '09:30',time '11:00')
            ) as windows(weekday,start_time,end_time)
            where windows.weekday=v_day
              and new.start_time>=windows.start_time
              and new.end_time<=windows.end_time
              and new.end_time>new.start_time
          ) then
            raise exception 'Ce cours adulte ne respecte pas le planning collectif confirmé du Coach B.';
          end if;
        elsif v_day not in (1,2,3,4,5) then
          raise exception 'Les cours collectifs adultes sont prévus du lundi au vendredi.';
        end if;

        if new.session_date in (
          date '2026-11-01',date '2026-11-11',date '2026-12-25',date '2027-01-01',
          date '2027-03-29',date '2027-05-01',date '2027-05-06',date '2027-05-08',date '2027-05-17'
        ) and not (v_is_coach_b and new.session_date=date '2027-05-08' and v_day=6) then
          raise exception 'Aucun cours collectif adulte les jours fériés.';
        end if;
      elsif new.audience='enfants' then
        if v_stage then
          if new.session_date in (date '2026-12-25',date '2027-01-01') then
            raise exception 'Aucun stage les jours fériés.';
          end if;
        elsif v_vacation_saturday then
          null;
        elsif v_is_coach_b then
          if v_day not in (2,3,6) then
            raise exception 'Les cours collectifs enfants du Coach B sont prévus le mardi, mercredi et samedi.';
          end if;
          if not exists (
            select 1
            from (values
              (2,time '17:30',time '19:00'),
              (3,time '09:30',time '11:00'),
              (3,time '11:00',time '12:30'),
              (3,time '13:30',time '15:00'),
              (3,time '15:00',time '16:30'),
              (3,time '16:30',time '18:00'),
              (6,time '11:00',time '12:00')
            ) as windows(weekday,start_time,end_time)
            where windows.weekday=v_day
              and new.start_time>=windows.start_time
              and new.end_time<=windows.end_time
              and new.end_time>new.start_time
          ) then
            raise exception 'Ce cours enfant ne respecte pas le planning collectif confirmé du Coach B.';
          end if;
        else
          if v_day not in (3,6) then
            raise exception 'Les cours collectifs enfants sont prévus les mercredis et samedis.';
          end if;
          if new.end_time<=new.start_time
             or (v_day=3 and (new.start_time<time '09:30' or new.end_time>time '18:00'))
             or (v_day=6 and (new.start_time<time '09:30' or new.end_time>time '14:30')) then
            raise exception 'Les cours enfants doivent respecter les horaires du mercredi (9 h 30–18 h) ou du samedi (9 h 30–14 h 30).';
          end if;
        end if;
      else
        raise exception 'Public du cours collectif invalide.';
      end if;
    end if;
  end if;
  return new;
end;
$function$;

-- Coach B (Margaux): remplace les blocs larges par les 14 créneaux exacts.
-- Les séances passées sont conservées ; seules les séances futures sont réalignées.
-- Les créneaux, compteurs et réservations restent strictement propres à chaque coach.

-- Permit the two Coach B-specific weekday/public combinations without widening Coach A.
alter table public.group_course_series
  drop constraint if exists group_course_series_check1;

alter table public.group_course_series
  add constraint group_course_series_check1
  check (
    (audience='adultes' and weekday = any(array[1,2,3,4,5]))
    or (audience='enfants' and weekday = any(array[3,6]))
    or (coach_id='5360a637-eed3-4201-87f0-437f67baffac'::uuid and audience='adultes' and weekday=6)
    or (coach_id='5360a637-eed3-4201-87f0-437f67baffac'::uuid and audience='enfants' and weekday=2)
  );

do $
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

  -- Autorise les jours nécessaires à Margaux tout en conservant la validation
  -- stricte des jours et horaires propres à chaque coach via les triggers ci-dessous.
  alter table public.group_course_series drop constraint if exists group_course_series_check1;
  alter table public.group_course_series
    add constraint group_course_series_check1 check (
      (audience = 'adultes' and weekday = any(array[1,2,3,4,5,6]))
      or (audience = 'enfants' and weekday = any(array[2,3,6]))
    );

  create or replace function private.validate_coach_b_group_schedule()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $function$
  declare
    v_email text;
    v_weekday integer;
    v_start time;
    v_end time;
    v_audience text;
  begin
    select lower(p.email) into v_email
    from public.profiles p
    where p.id = new.coach_id and p.role = 'coach' and p.archived_at is null;

    if tg_table_name = 'group_course_series' then
      v_weekday := new.weekday;
    else
      v_weekday := extract(isodow from new.session_date)::integer;
    end if;

    if v_email is distinct from 'coachb@gmail.com' then
      if (new.audience = 'adultes' and v_weekday not in (1,2,3,4,5))
         or (new.audience = 'enfants' and v_weekday not in (3,6)) then
        raise exception 'Ce jour ne correspond pas au calendrier collectif autorisé pour ce coach.';
      end if;
      return new;
    end if;

    if tg_table_name = 'group_course_series' then
      v_start := new.start_time;
      v_end := new.end_time;
      v_audience := new.audience;
    else
      v_weekday := extract(isodow from new.session_date)::integer;
      v_start := new.start_time;
      v_end := new.end_time;
      v_audience := new.audience;
    end if;

    if not exists (
      select 1
      from (values
        ('adultes'::text,1,time '18:00',time '19:30'),
        ('adultes',1,time '19:30',time '21:00'),
        ('adultes',2,time '12:15',time '13:45'),
        ('enfants',2,time '17:30',time '19:00'),
        ('adultes',2,time '19:00',time '20:30'),
        ('enfants',3,time '09:30',time '11:00'),
        ('enfants',3,time '11:00',time '12:30'),
        ('enfants',3,time '13:30',time '15:00'),
        ('enfants',3,time '15:00',time '16:30'),
        ('enfants',3,time '16:30',time '18:00'),
        ('adultes',3,time '18:00',time '19:30'),
        ('adultes',4,time '18:00',time '19:30'),
        ('adultes',6,time '09:30',time '11:00'),
        ('enfants',6,time '11:00',time '12:00')
      ) as allowed(audience,weekday,start_time,end_time)
      where allowed.audience = v_audience
        and allowed.weekday = v_weekday
        and allowed.start_time = v_start
        and allowed.end_time = v_end
    ) then
      raise exception 'Ce créneau ne correspond pas au planning collectif officiel du Coach B.';
    end if;

    return new;
  end;
  $function$;

  drop trigger if exists validate_coach_b_group_series_schedule on public.group_course_series;
  create trigger validate_coach_b_group_series_schedule
    before insert or update on public.group_course_series
    for each row execute function private.validate_coach_b_group_schedule();

  drop trigger if exists validate_coach_b_group_session_schedule on public.group_sessions;
  create trigger validate_coach_b_group_session_schedule
    before insert or update on public.group_sessions
    for each row execute function private.validate_coach_b_group_schedule();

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
      court_count = 1,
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

  -- Les anciennes séances Coach B ont un nombre de terrains non renseigné.
  -- Elles occupent déjà ces mêmes plages larges dans le planning partagé.
  -- On désactive uniquement le contrôle de capacité pendant ce remplacement atomique ;
  -- le contrôle des dates reste actif et les conflits horaires sont vérifiés en fin de migration.
  -- Chaque bloc Coach B réserve un terrain : les contrôles de capacité restent actifs.

  -- Met à jour les occurrences futures existantes sans toucher aux séances passées.
  update public.group_sessions g
  set title = s.title,
      theme = s.theme,
      start_time = s.start_time,
      end_time = s.end_time,
      audience = s.audience,
      court_count = 1,
      shared_activity_id = s.shared_activity_id
  from public.group_course_series s
  where g.series_id = s.id
    and g.coach_id = v_coach_id
    and s.coach_id = v_coach_id
    and g.session_date >= current_date;

  -- Ajoute les six créneaux qui n'existaient pas encore comme séries autonomes.
  insert into public.group_course_series
    (coach_id,title,audience,weekday,start_time,end_time,court_number,court_count,target_sessions,theme,season_start,season_end,active)
  select
    v_coach_id,d.title,d.audience,d.weekday,d.start_time,d.end_time,null,1,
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

  if (select count(*) from public.group_course_series
      where coach_id=v_coach_id and active=true) <> 14 then
    raise exception 'Le planning Coach B doit contenir exactement 14 séries actives.';
  end if;

  if exists (
    select 1
    from public.group_sessions a
    join public.group_sessions b on b.coach_id=a.coach_id and b.session_date=a.session_date and a.id<b.id
      and a.start_time<b.end_time and a.end_time>b.start_time
    where a.coach_id=v_coach_id
      and a.status in ('scheduled','completed')
      and b.status in ('scheduled','completed')
  ) then
    raise exception 'Chevauchement détecté entre deux cours collectifs du Coach B.';
  end if;

  if exists (
    select 1
    from public.group_sessions g
    join public.booking_requests b on b.coach_id=g.coach_id and b.session_date=g.session_date
      and b.status in ('pending','accepted')
      and g.status in ('scheduled','completed')
      and g.start_time < b.start_time + make_interval(mins=>b.duration_minutes)
      and g.end_time > b.start_time
    where g.coach_id=v_coach_id and g.session_date>=current_date
  ) or exists (
    select 1
    from public.group_sessions g
    join public.training_sessions s on s.created_by=g.coach_id and s.session_date=g.session_date
      and lower(coalesce(s.status,'')) not in ('cancelled','canceled','annulé','annulee','annulée','completed','done','terminé','termine')
      and g.status in ('scheduled','completed')
      and g.start_time < coalesce(s.session_time,time '00:00') + make_interval(mins=>coalesce(s.duration_minutes,60))
      and g.end_time > coalesce(s.session_time,time '00:00')
    where g.coach_id=v_coach_id and g.session_date>=current_date
  ) then
    raise exception 'Une réservation ou une séance particulière chevauche le nouveau planning du Coach B.';
  end if;

end
$$;
