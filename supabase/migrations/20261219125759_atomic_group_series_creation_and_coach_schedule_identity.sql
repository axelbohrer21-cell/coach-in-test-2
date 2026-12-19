-- Coach schedule identity is stored in coach_settings.preferences and linked by coach_id.
-- Email is used only once to initialize the existing TEST coach profiles; runtime checks use the authenticated relation.
begin;

-- Configure les profils existants par relation coach_settings -> profiles.
-- L'adresse e-mail sert uniquement à l'initialisation ; le runtime utilise coach_id.
insert into public.coach_settings (coach_id, timezone, preferences, updated_at)
select p.id, 'Europe/Paris', jsonb_build_object(
  'coach_schedule_type', case lower(p.email)
    when 'coacha@gmail.com' then 'coach_a'
    when 'coachb@gmail.com' then 'coach_b'
  end
), now()
from public.profiles p
where p.role='coach' and p.archived_at is null
  and lower(p.email) in ('coacha@gmail.com','coachb@gmail.com')
on conflict (coach_id) do update
set preferences=coalesce(coach_settings.preferences,'{}'::jsonb)||excluded.preferences,
    updated_at=now();

create or replace function public.guard_coach_in_schedule_dates()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_day integer;
  v_stage boolean := false;
  v_vacation_saturday boolean := false;
  v_coach_schedule_type text;
  v_is_coach_b boolean := false;
  v_coach_b_vacation_saturday boolean := false;
begin
  if tg_table_name in ('training_sessions','booking_requests') then
    if not public.is_private_lesson_date_allowed(new.session_date) then
      raise exception 'Les cours particuliers sont suspendus le dimanche et les jours fériés (sauf le 8 mai).';
    end if;
  elsif tg_table_name='group_sessions' then
    select cs.preferences->>'coach_schedule_type' into v_coach_schedule_type
    from public.coach_settings cs where cs.coach_id=new.coach_id;
    v_is_coach_b := v_coach_schedule_type='coach_b';
    if new.session_date between date '2026-09-14' and date '2027-06-20'
       and coalesce(new.status,'scheduled') <> 'cancelled' then
      v_day := extract(isodow from new.session_date)::integer;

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

create or replace function private.validate_coach_b_group_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_coach_schedule_type text;
  v_is_coach_b boolean;
begin
  select cs.preferences->>'coach_schedule_type' into v_coach_schedule_type
  from public.coach_settings cs where cs.coach_id=new.coach_id;
  v_is_coach_b := v_coach_schedule_type='coach_b';

  if not v_is_coach_b then
    if (new.audience = 'adultes' and new.weekday not in (1,2,3,4,5))
       or (new.audience = 'enfants' and new.weekday not in (3,6)) then
      raise exception 'Ce jour ne correspond pas au calendrier collectif autorisé pour ce coach.';
    end if;
    return new;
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
    where allowed.audience = new.audience
      and allowed.weekday = new.weekday
      and allowed.start_time = new.start_time
      and allowed.end_time = new.end_time
  ) then
    raise exception 'Ce créneau ne correspond pas au planning collectif officiel du Coach B.';
  end if;

  return new;
end;
$function$;

create or replace function private.validate_coach_b_group_session_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_weekday integer;
  v_coach_schedule_type text;
begin
  if new.session_date < current_date then
    return new;
  end if;

  select cs.preferences->>'coach_schedule_type' into v_coach_schedule_type
  from public.coach_settings cs where cs.coach_id=new.coach_id;
  if v_coach_schedule_type is distinct from 'coach_b' then
    return new;
  end if;

  v_weekday := extract(isodow from new.session_date)::integer;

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
    where allowed.audience = new.audience
      and allowed.weekday = v_weekday
      and allowed.start_time = new.start_time
      and allowed.end_time = new.end_time
  ) then
    raise exception 'Ce cours collectif ne correspond pas à un créneau exact du planning Coach B.';
  end if;

  return new;
end;
$function$;


-- Création atomique : une seule transaction pour la série et toutes ses occurrences.
create or replace function public.create_group_course_series_with_sessions(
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
begin
  if v_coach_id is null then
    raise exception 'Session coach absente ou expirée. Reconnecte-toi puis réessaie.';
  end if;
  if jsonb_typeof(p_series) is distinct from 'object'
     or jsonb_typeof(p_sessions) is distinct from 'array'
     or jsonb_array_length(p_sessions)=0 then
    raise exception 'Données de création du cours collectif invalides.';
  end if;

  insert into public.group_course_series (
    coach_id,title,audience,weekday,start_time,end_time,court_number,
    target_sessions,theme,season_start,season_end,court_count
  ) values (
    v_coach_id,
    nullif(btrim(p_series->>'title'),''),
    p_series->>'audience',
    (p_series->>'weekday')::smallint,
    (p_series->>'start_time')::time,
    (p_series->>'end_time')::time,
    null,
    (p_series->>'target_sessions')::integer,
    coalesce(p_series->>'theme',''),
    (p_series->>'season_start')::date,
    (p_series->>'season_end')::date,
    (p_series->>'court_count')::smallint
  ) returning * into v_series;

  insert into public.group_sessions (
    coach_id,series_id,title,theme,session_date,start_time,end_time,
    court_number,court_count,audience,status
  )
  select
    v_coach_id,v_series.id,x.title,coalesce(x.theme,''),x.session_date,
    x.start_time,x.end_time,null,coalesce(x.court_count,v_series.court_count),
    x.audience,coalesce(x.status,'scheduled')
  from jsonb_to_recordset(p_sessions) as x(
    title text,theme text,session_date date,start_time time,end_time time,
    court_count smallint,audience text,status text
  );
  get diagnostics v_saved_count = row_count;

  if v_saved_count <> jsonb_array_length(p_sessions) then
    raise exception 'Enregistrement incomplet des séances : %/% occurrences.',
      v_saved_count,jsonb_array_length(p_sessions);
  end if;

  return jsonb_build_object('series',to_jsonb(v_series),'saved_count',v_saved_count);
end;
$function$;

revoke all on function public.create_group_course_series_with_sessions(jsonb,jsonb) from public, anon;
grant execute on function public.create_group_course_series_with_sessions(jsonb,jsonb) to authenticated;

commit;
