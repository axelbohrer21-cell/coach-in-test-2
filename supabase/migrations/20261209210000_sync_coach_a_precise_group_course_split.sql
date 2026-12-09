-- Synchronise Coach A's precise collective-course split with the validated test schedule.
-- Keep historical rows; future broad recurring rows are marked cancelled, then exact rows are generated.
-- Also correct Margaux's known court counts so shared-court capacity reflects the test schedule.
-- No bookings, players, coach-player links, conversations or messages are modified.

do $$
declare
  v_axel_id uuid;
  v_margaux_id uuid;
begin
  select id into v_axel_id
  from public.profiles
  where lower(email)='coacha@gmail.com' and role='coach' and archived_at is null;

  select id into v_margaux_id
  from public.profiles
  where lower(email)='coachb@gmail.com' and role='coach' and archived_at is null;

  if v_axel_id is null or v_margaux_id is null then
    raise exception 'Coach A or Coach B profile is missing; schedule sync aborted.';
  end if;

  -- Retire only future sessions generated from Axel's previous active recurring series.
  update public.group_sessions
  set status='cancelled'
  where coach_id=v_axel_id
    and series_id in (
      select id from public.group_course_series
      where coach_id=v_axel_id and active=true
    )
    and session_date>=date '2026-12-10'
    and status='scheduled'
    and coalesce(theme,'')<>'Stage enfants'
    and title not like 'Cours collectif enfants · Samedi vacances%';

  -- On school-holiday Saturdays, only Terrain 1 remains active in the validated schedule.
  update public.group_sessions
  set status='cancelled'
  where coach_id=v_axel_id
    and session_date in (date '2026-12-19',date '2027-02-20',date '2027-04-17')
    and status='scheduled'
    and (title like '%Terrain 2' or title like '%Terrain 3');

  update public.group_course_series
  set active=false
  where coach_id=v_axel_id and active=true;

  -- Fix missing/unknown court counts on Margaux's existing series to match the test schedule.
  update public.group_course_series
  set court_count=case
    when weekday=2 and start_time=time '12:15' and end_time=time '13:45' then 2
    when weekday=2 and start_time=time '17:30' and end_time=time '19:00' and audience='enfants' then 2
    when weekday=3 and start_time=time '09:30' and end_time=time '11:00' and audience='enfants' then 1
    when weekday=3 and start_time=time '18:00' and end_time=time '19:30' and audience='adultes' then 3
    when weekday=4 and start_time=time '18:00' and end_time=time '19:30' and audience='adultes' then 1
    when weekday=6 and start_time=time '09:30' and end_time=time '11:00' and audience='adultes' then 2
    when weekday=6 and start_time=time '11:00' and end_time=time '12:00' and audience='enfants' then 1
    else court_count
  end
  where coach_id=v_margaux_id and active=true;

  update public.group_sessions
  set court_count=case
    when extract(isodow from session_date)::int=2 and start_time=time '12:15' and end_time=time '13:45' then 2
    when extract(isodow from session_date)::int=2 and start_time=time '17:30' and end_time=time '19:00' and audience='enfants' then 2
    when extract(isodow from session_date)::int=3 and start_time=time '09:30' and end_time=time '11:00' and audience='enfants' then 1
    when extract(isodow from session_date)::int=3 and start_time=time '18:00' and end_time=time '19:30' and audience='adultes' then 3
    when extract(isodow from session_date)::int=4 and start_time=time '18:00' and end_time=time '19:30' and audience='adultes' then 1
    when extract(isodow from session_date)::int=6 and start_time=time '09:30' and end_time=time '11:00' and audience='adultes' then 2
    when extract(isodow from session_date)::int=6 and start_time=time '11:00' and end_time=time '12:00' and audience='enfants' then 1
    else court_count
  end
  where coach_id=v_margaux_id and session_date>=date '2026-12-10';
end
$$;

with coach as (
  select id as coach_id
  from public.profiles
  where lower(email)='coacha@gmail.com' and role='coach' and archived_at is null
),
defs(weekday,audience,start_time,end_time,court_no,target_sessions,shared_id) as (
  values
    (1,'adultes',time '17:00',time '18:30',1,28,null::uuid),
    (1,'adultes',time '17:00',time '18:30',2,28,null::uuid),
    (1,'adultes',time '18:30',time '19:30',1,28,'b3f42c8e-81a7-4a2d-b54a-31b7f7c29a10'::uuid),
    (1,'adultes',time '18:30',time '19:30',2,28,'b3f42c8e-81a7-4a2d-b54a-31b7f7c29a10'::uuid),
    (1,'adultes',time '19:30',time '21:00',1,28,null::uuid),
    (1,'adultes',time '19:30',time '21:00',2,28,null::uuid),
    (2,'adultes',time '17:30',time '19:00',1,28,null::uuid),
    (2,'adultes',time '19:00',time '20:30',1,28,'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid),
    (2,'adultes',time '19:00',time '20:30',2,28,'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid),
    (2,'adultes',time '19:00',time '20:30',3,28,'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid),
    (3,'enfants',time '09:30',time '11:00',1,30,null::uuid),
    (3,'enfants',time '09:30',time '11:00',2,30,null::uuid),
    (3,'enfants',time '11:00',time '12:30',1,30,null::uuid),
    (3,'enfants',time '11:00',time '12:30',2,30,null::uuid),
    (3,'enfants',time '14:00',time '15:00',1,30,null::uuid),
    (3,'enfants',time '15:00',time '16:30',1,30,'31500000-0000-4000-8000-000000000001'::uuid),
    (3,'enfants',time '15:00',time '16:30',2,30,'31500000-0000-4000-8000-000000000001'::uuid),
    (3,'enfants',time '15:00',time '16:30',3,30,'31500000-0000-4000-8000-000000000001'::uuid),
    (3,'enfants',time '16:30',time '18:00',1,30,'31650000-0000-4000-8000-000000000002'::uuid),
    (3,'enfants',time '16:30',time '18:00',2,30,'31650000-0000-4000-8000-000000000002'::uuid),
    (3,'enfants',time '16:30',time '18:00',3,30,'31650000-0000-4000-8000-000000000002'::uuid),
    (3,'adultes',time '18:00',time '19:30',1,28,'1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid),
    (3,'adultes',time '18:00',time '19:30',2,28,'1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid),
    (3,'adultes',time '18:00',time '19:30',3,28,'1425a28b-2e17-4cc4-a120-d3cdffc5ce28'::uuid),
    (3,'adultes',time '19:30',time '21:00',1,28,null::uuid),
    (3,'adultes',time '19:30',time '21:00',2,28,null::uuid),
    (3,'adultes',time '19:30',time '21:00',3,28,null::uuid),
    (4,'adultes',time '17:30',time '19:00',1,28,null::uuid),
    (4,'adultes',time '17:30',time '19:00',2,28,null::uuid),
    (5,'adultes',time '17:30',time '18:30',1,28,null::uuid),
    (5,'adultes',time '17:30',time '18:30',2,28,null::uuid),
    (5,'adultes',time '18:30',time '20:00',1,28,null::uuid),
    (5,'adultes',time '18:30',time '20:00',2,28,null::uuid),
    (6,'enfants',time '09:30',time '11:00',1,30,null::uuid),
    (6,'enfants',time '11:00',time '12:30',1,30,null::uuid),
    (6,'enfants',time '11:00',time '12:30',2,30,null::uuid),
    (6,'enfants',time '13:00',time '14:30',1,30,null::uuid),
    (6,'enfants',time '13:00',time '14:30',2,30,null::uuid)
),
series as (
  select
    c.coach_id,
    'Cours collectifs '||d.audience||' · '||
      case d.weekday
        when 1 then 'Lundi' when 2 then 'Mardi' when 3 then 'Mercredi'
        when 4 then 'Jeudi' when 5 then 'Vendredi' else 'Samedi'
      end||
      ' · Terrain '||d.court_no||
      case when d.weekday=4 then ''
        else ' · '||to_char(d.start_time,'FMHH24')||'h'||to_char(d.start_time,'MI')||
             '–'||to_char(d.end_time,'FMHH24')||'h'||to_char(d.end_time,'MI')
      end as title,
    d.audience,d.weekday,d.start_time,d.end_time,d.target_sessions,d.shared_id
  from defs d cross join coach c
)
insert into public.group_course_series
  (coach_id,title,audience,weekday,start_time,end_time,court_number,court_count,target_sessions,theme,season_start,season_end,active,shared_activity_id)
select
  s.coach_id,s.title,s.audience,s.weekday,s.start_time,s.end_time,null,1,s.target_sessions,
  'Cours collectif',date '2026-09-14',date '2027-06-20',true,s.shared_id
from series s;

with coach as (
  select id as coach_id
  from public.profiles
  where lower(email)='coacha@gmail.com' and role='coach' and archived_at is null
),
dates as (
  select d::date as session_date
  from generate_series(date '2026-12-10',date '2027-06-20',interval '1 day') d
)
insert into public.group_sessions
  (coach_id,series_id,title,theme,session_date,start_time,end_time,court_number,audience,status,court_count,shared_activity_id)
select
  s.coach_id,s.id,s.title,s.theme,d.session_date,s.start_time,s.end_time,null,
  s.audience,'scheduled',s.court_count,s.shared_activity_id
from public.group_course_series s
join coach c on c.coach_id=s.coach_id
cross join dates d
where s.active
  and extract(isodow from d.session_date)::int=s.weekday
  and not (
    d.session_date between date '2026-12-19' and date '2027-01-04'
    or d.session_date between date '2027-02-20' and date '2027-03-08'
    or d.session_date between date '2027-04-17' and date '2027-05-03'
  )
  and d.session_date not in (date '2027-03-29',date '2027-04-05')
  and (
    s.audience='enfants'
    or d.session_date not in (
      date '2027-01-01',date '2027-03-29',date '2027-05-01',
      date '2027-05-06',date '2027-05-08',date '2027-05-17'
    )
  );

-- Expected result: 38 active Axel series, 756 recurring future sessions,
-- 93 existing stage sessions, and 3 existing holiday-Saturday sessions remain scheduled.
