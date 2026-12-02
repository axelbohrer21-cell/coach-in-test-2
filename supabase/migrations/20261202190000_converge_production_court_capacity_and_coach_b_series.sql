
-- Production convergence: preserve private booking court assignments while
-- adding the shared four-court model used by the validated TEST application.
alter table public.group_sessions
  add column if not exists court_count smallint default 1,
  add column if not exists shared_activity_id uuid;
alter table public.group_sessions alter column court_count drop not null;
alter table public.group_sessions alter column court_count set default 1;

alter table public.group_course_series
  add column if not exists court_count smallint default 1,
  add column if not exists shared_activity_id uuid;
alter table public.group_course_series alter column court_count drop not null;
alter table public.group_course_series alter column court_count set default 1;
alter table public.group_course_series alter column court_number drop not null;

alter table public.shared_court_occupancy
  add column if not exists court_count smallint,
  add column if not exists audience text,
  add column if not exists shared_activity_id uuid;
alter table public.shared_court_occupancy alter column court_count drop not null;
alter table public.shared_court_occupancy alter column court_count drop default;

alter table public.booking_requests
  add column if not exists court_count smallint not null default 1;
alter table public.booking_requests alter column court_count set default 1;
alter table public.booking_requests alter column court_count set not null;

alter table public.training_sessions
  add column if not exists court_count smallint not null default 1;
alter table public.training_sessions alter column court_count set default 1;
alter table public.training_sessions alter column court_count set not null;

-- Align the five remaining column-contract differences after checking data.
do $schema_guard$
begin
  if exists(select 1 from public.evaluations where created_by is null) then
    raise exception 'Convergence stopped: evaluations.created_by contains NULL values.';
  end if;
  if exists(select 1 from public.training_sessions where created_by is null) then
    raise exception 'Convergence stopped: training_sessions.created_by contains NULL values.';
  end if;
  update public.profiles set email='' where email is null;
  alter table public.evaluations alter column created_by set not null;
  alter table public.evaluations alter column coach_private_notes drop not null;
  alter table public.evaluations alter column coach_private_notes drop default;
  alter table public.profiles alter column email set default '';
  alter table public.profiles alter column email set not null;
  alter table public.training_sessions alter column created_by set not null;
end;
$schema_guard$;

alter table public.group_sessions drop constraint if exists group_sessions_court_count_check;
alter table public.group_sessions add constraint group_sessions_court_count_check
  check (court_count between 1 and 4 or court_count is null);
alter table public.group_course_series drop constraint if exists group_course_series_court_count_check;
alter table public.group_course_series add constraint group_course_series_court_count_check
  check (court_count between 1 and 4 or court_count is null);
alter table public.shared_court_occupancy drop constraint if exists shared_court_occupancy_court_count_check;
alter table public.shared_court_occupancy add constraint shared_court_occupancy_court_count_check
  check (court_count between 1 and 4 or court_count is null);
alter table public.booking_requests drop constraint if exists booking_requests_court_count_check;
alter table public.booking_requests add constraint booking_requests_court_count_check check (court_count=1);
alter table public.training_sessions drop constraint if exists training_sessions_court_count_check;
alter table public.training_sessions add constraint training_sessions_court_count_check check (court_count=1);


CREATE OR REPLACE FUNCTION private.max_club_court_occupancy(p_start timestamp without time zone, p_end timestamp without time zone, p_exclude_source_kind text, p_exclude_source_id uuid, p_add_group_count smallint)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.max_club_court_occupancy(
    p_start,p_end,p_exclude_source_kind,p_exclude_source_id,p_add_group_count,null,null
  );
$function$


CREATE OR REPLACE FUNCTION private.max_club_court_occupancy(p_start timestamp without time zone, p_end timestamp without time zone, p_exclude_source_kind text, p_exclude_source_id uuid, p_add_group_count smallint, p_add_shared_activity_id uuid, p_add_coach_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_max integer;
begin
  with points as (
    select p_start as at_time
    union
    select (o.session_date+o.start_time)::timestamp
    from public.shared_court_occupancy o
    where o.status in ('scheduled','pending','accepted','confirmed','completed')
      and (p_exclude_source_kind is null or p_exclude_source_id is null or not (o.source_kind=p_exclude_source_kind and o.source_id=p_exclude_source_id))
      and (o.session_date+o.start_time)>p_start
      and (o.session_date+o.start_time)<p_end
      and (o.session_date+o.end_time)>p_start
    union
    select (o.session_date+o.end_time)::timestamp
    from public.shared_court_occupancy o
    where o.status in ('scheduled','pending','accepted','confirmed','completed')
      and (p_exclude_source_kind is null or p_exclude_source_id is null or not (o.source_kind=p_exclude_source_kind and o.source_id=p_exclude_source_id))
      and (o.session_date+o.start_time)<p_end
      and (o.session_date+o.end_time)>p_start
      and (o.session_date+o.end_time)<p_end
  ), totals as (
    select points.at_time,coalesce(sum(activity.occupied_courts),0)::integer as occupied_courts
    from points
    cross join lateral (
      with active_rows as (
        select
          case when o.source_kind='group_session'
            then coalesce(o.shared_activity_id::text,'group:'||o.id::text)
            else 'private:'||o.id::text end as activity_key,
          case when o.source_kind='group_session' then o.shared_activity_id else null::uuid end as shared_activity_id,
          case when o.source_kind='group_session' then o.coach_id else null::uuid end as coach_id,
          o.court_count
        from public.shared_court_occupancy o
        where o.status in ('scheduled','pending','accepted','confirmed','completed')
          and (p_exclude_source_kind is null or p_exclude_source_id is null or not (o.source_kind=p_exclude_source_kind and o.source_id=p_exclude_source_id))
          and (o.session_date+o.start_time)<=points.at_time
          and (o.session_date+o.end_time)>points.at_time
        union all
        select
          coalesce(p_add_shared_activity_id::text,'new:'||coalesce(p_add_coach_id::text,'unknown')||':'||points.at_time::text),
          p_add_shared_activity_id,p_add_coach_id,p_add_group_count
        where p_add_group_count is null or p_add_group_count>0
      ), per_coach as (
        select activity_key,shared_activity_id,coach_id,
               bool_or(court_count is null) as unknown,
               coalesce(sum(court_count),0)::integer as coach_courts
        from active_rows
        group by activity_key,shared_activity_id,coach_id
      ), per_activity as (
        select activity_key,shared_activity_id,
               bool_or(unknown) as unknown,
               case when bool_or(unknown) then 4
                    when shared_activity_id is not null then max(coach_courts)
                    else sum(coach_courts) end as occupied_courts
        from per_coach
        group by activity_key,shared_activity_id
      )
      select coalesce(sum(occupied_courts),0)::integer as occupied_courts
      from per_activity
    ) activity
    group by points.at_time
  )
  select coalesce(max(occupied_courts),0)::integer into v_max from totals;
  return v_max;
end;
$function$


CREATE OR REPLACE FUNCTION private.get_club_court_capacity(p_start_date date, p_end_date date)
 RETURNS TABLE(session_date date, slot_start time without time zone, occupied_courts integer, available_courts integer, capacity_known boolean, shared_plateau boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not (public.is_coach() or public.is_player()) then
    raise exception 'Connexion requise.';
  end if;
  if public.is_player() and not exists (
    select 1 from public.coach_players cp where cp.player_id=auth.uid()
  ) then
    raise exception 'Aucun coach associé à ce compte.';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date<p_start_date
     or p_end_date>p_start_date+366 then
    raise exception 'Période de consultation invalide.';
  end if;

  return query
  select d.day::date,slots.slot_start::time,
         coalesce(cap.occupied_courts,0)::integer,
         greatest(0,4-coalesce(cap.occupied_courts,0))::integer,
         not coalesce(cap.unknown,false),
         coalesce(cap.shared_plateau,false)
  from generate_series(p_start_date::timestamp,p_end_date::timestamp,interval '1 day') as d(day)
  cross join lateral generate_series(d.day+time '08:00',d.day+time '21:30',interval '30 minutes') as slots(slot_start)
  left join lateral (
    with active_rows as (
      select
        case when o.source_kind='group_session'
          then coalesce(o.shared_activity_id::text,'group:'||o.id::text)
          else 'private:'||o.id::text end as activity_key,
        case when o.source_kind='group_session' then o.shared_activity_id else null::uuid end as shared_activity_id,
        case when o.source_kind='group_session' then o.coach_id else null::uuid end as coach_id,
        o.court_count
      from public.shared_court_occupancy o
      where o.status in ('scheduled','pending','accepted','confirmed','completed')
        and o.session_date=d.day::date
        and (o.session_date+o.start_time)<slots.slot_start+interval '30 minutes'
        and (o.session_date+o.end_time)>slots.slot_start
    ), per_coach as (
      select activity_key,shared_activity_id,coach_id,
             bool_or(court_count is null) as unknown,
             coalesce(sum(court_count),0)::integer as coach_courts
      from active_rows
      group by activity_key,shared_activity_id,coach_id
    ), per_activity as (
      select activity_key,shared_activity_id,
             bool_or(unknown) as unknown,
             case when bool_or(unknown) then 4
                  when shared_activity_id is not null then max(coach_courts)
                  else sum(coach_courts) end as occupied_courts,
             count(distinct coach_id) as coach_count
      from per_coach
      group by activity_key,shared_activity_id
    )
    select coalesce(bool_or(pa.unknown),false) as unknown,
           case when coalesce(bool_or(pa.unknown),false) then 4
                else coalesce(sum(pa.occupied_courts),0)::integer end as occupied_courts,
           coalesce(bool_or(pa.shared_activity_id is not null and pa.coach_count>1 and pa.occupied_courts>=3),false) as shared_plateau
    from per_activity pa
  ) cap on true
  order by d.day,slots.slot_start;
end;
$function$


CREATE OR REPLACE FUNCTION public.get_club_court_capacity(p_start_date date, p_end_date date)
 RETURNS TABLE(session_date date, slot_start time without time zone, occupied_courts integer, available_courts integer, capacity_known boolean, shared_plateau boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select * from private.get_club_court_capacity(p_start_date,p_end_date);
$function$


CREATE OR REPLACE FUNCTION private.guard_group_shared_court_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_start timestamp;
  v_end timestamp;
  v_max integer;
begin
  new.court_number := null;

  if new.status in ('scheduled','completed') then
    v_start:=new.session_date+new.start_time;
    v_end:=new.session_date+new.end_time;
    perform pg_advisory_xact_lock(hashtextextended('club-courts:'||new.session_date::text,0));

    if exists (
      select 1 from public.group_sessions g
      where g.coach_id=new.coach_id and g.session_date=new.session_date
        and g.id is distinct from new.id
        and g.status in ('scheduled','completed')
        and (g.session_date+g.start_time)<v_end
        and (g.session_date+g.end_time)>v_start
        and not (g.start_time=new.start_time and g.end_time=new.end_time and g.audience=new.audience)
    ) then
      raise exception 'Ce coach a déjà un autre cours collectif sur ce créneau.';
    end if;

    if exists (
      select 1 from public.booking_requests b
      where b.coach_id=new.coach_id and b.session_date=new.session_date
        and b.status in ('pending','accepted')
        and (b.session_date+b.start_time)<v_end
        and (b.session_date+b.start_time+make_interval(mins=>b.duration_minutes))>v_start
    ) or exists (
      select 1 from public.training_sessions s
      where s.created_by=new.coach_id and s.session_date=new.session_date
        and (s.session_date+coalesce(s.session_time,time '00:00'))<v_end
        and (s.session_date+coalesce(s.session_time,time '00:00')+make_interval(mins=>coalesce(s.duration_minutes,60)))>v_start
        and lower(coalesce(s.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled')
    ) then
      raise exception 'Ce coach a déjà un cours particulier sur ce créneau.';
    end if;

    v_max:=private.max_club_court_occupancy(
      v_start,v_end,'group_session',new.id,new.court_count,new.shared_activity_id,new.coach_id
    );
    if v_max>4 then
      raise exception 'Les terrains disponibles ne permettent pas ce cours collectif en plus des cours particuliers déjà réservés.';
    end if;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION private.guard_training_shared_court_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_start timestamp;
  v_end timestamp;
  v_max integer;
begin
  if new.session_time is not null
     and lower(coalesce(new.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled') then
    v_start:=new.session_date+new.session_time;
    v_end:=v_start+make_interval(mins=>new.duration_minutes);
    perform pg_advisory_xact_lock(hashtextextended('club-courts:'||new.session_date::text,0));
    if exists (
      select 1 from public.group_sessions g
      where g.coach_id=new.created_by and g.session_date=new.session_date
        and g.status in ('scheduled','completed')
        and (g.session_date+g.start_time)<v_end
        and (g.session_date+g.end_time)>v_start
    ) or exists (
      select 1 from public.booking_requests b
      where b.coach_id=new.created_by and b.session_date=new.session_date
        and b.status in ('pending','accepted')
        and (b.session_date+b.start_time)<v_end
        and (b.session_date+b.start_time+make_interval(mins=>b.duration_minutes))>v_start
    ) or exists (
      select 1 from public.training_sessions s
      where s.created_by=new.created_by and s.id is distinct from new.id
        and s.session_date=new.session_date
        and (s.session_date+coalesce(s.session_time,time '00:00'))<v_end
        and (s.session_date+coalesce(s.session_time,time '00:00')+make_interval(mins=>coalesce(s.duration_minutes,60)))>v_start
        and lower(coalesce(s.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled')
    ) then
      raise exception 'Le coach a déjà une autre séance sur ce créneau.';
    end if;

    v_max:=private.max_club_court_occupancy(v_start,v_end,'private_session',new.id,0::smallint);
    if v_max+1>4 then
      raise exception 'Les quatre terrains sont déjà occupés sur une partie de ce créneau.';
    end if;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION private.clear_group_course_court_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.court_number := null;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.sync_group_shared_court_occupancy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    delete from public.shared_court_occupancy
    where source_kind='group_session' and source_id=old.id;
    return old;
  end if;

  if new.status in ('scheduled','completed') then
    insert into public.shared_court_occupancy
      (coach_id,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,source_kind,source_id,status)
    values
      (new.coach_id,new.session_date,new.start_time,new.end_time,null,
       new.court_count,new.shared_activity_id,new.audience,'group_session',new.id,
       case when new.status='completed' then 'completed' else 'scheduled' end)
    on conflict (source_kind,source_id) do update set
      coach_id=excluded.coach_id,session_date=excluded.session_date,
      start_time=excluded.start_time,end_time=excluded.end_time,
      court_number=null,court_count=excluded.court_count,
      shared_activity_id=excluded.shared_activity_id,
      audience=excluded.audience,status=excluded.status;
  else
    delete from public.shared_court_occupancy
    where source_kind='group_session' and source_id=new.id;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.sync_booking_shared_court_occupancy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    delete from public.shared_court_occupancy where source_kind='booking' and source_id=old.id;
    return old;
  end if;
  if new.status in ('pending','accepted') then
    insert into public.shared_court_occupancy
      (coach_id,session_date,start_time,end_time,court_number,court_count,audience,source_kind,source_id,status)
    values
      (new.coach_id,new.session_date,new.start_time,
       new.start_time + make_interval(mins=>new.duration_minutes),
       new.court_number,1,null,'booking',new.id,new.status)
    on conflict (source_kind,source_id) do update set
      coach_id=excluded.coach_id,session_date=excluded.session_date,
      start_time=excluded.start_time,end_time=excluded.end_time,
      court_number=excluded.court_number,court_count=1,audience=null,status=excluded.status;
  else
    delete from public.shared_court_occupancy where source_kind='booking' and source_id=new.id;
  end if;
  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.sync_training_shared_court_occupancy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    delete from public.shared_court_occupancy where source_kind='private_session' and source_id=old.id;
    return old;
  end if;
  if new.session_time is not null
     and lower(coalesce(new.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled') then
    insert into public.shared_court_occupancy
      (coach_id,session_date,start_time,end_time,court_number,court_count,audience,source_kind,source_id,status)
    values
      (new.created_by,new.session_date,new.session_time,
       new.session_time + make_interval(mins=>new.duration_minutes),
       new.court_number,1,null,'private_session',new.id,'scheduled')
    on conflict (source_kind,source_id) do update set
      coach_id=excluded.coach_id,session_date=excluded.session_date,
      start_time=excluded.start_time,end_time=excluded.end_time,
      court_number=excluded.court_number,court_count=1,audience=null,status=excluded.status;
  else
    delete from public.shared_court_occupancy where source_kind='private_session' and source_id=new.id;
  end if;
  return new;
end;
$function$



-- Pause capacity guards while normalizing the existing schedule.
drop trigger if exists guard_group_shared_court_capacity on public.group_sessions;
drop trigger if exists guard_training_shared_court_capacity on public.training_sessions;

do $coach_guard$
declare v_a uuid; v_b uuid; n integer;
begin
  select count(*),min(id) into n,v_a from public.profiles
  where lower(email)='coacha@gmail.com' and role='coach' and archived_at is null;
  if n<>1 then raise exception 'Expected exactly one active Coach A profile; found %.',n; end if;
  select count(*),min(id) into n,v_b from public.profiles
  where lower(email)='coachb@gmail.com' and role='coach' and archived_at is null;
  if n<>1 then raise exception 'Expected exactly one active Coach B profile; found %.',n; end if;
end;
$coach_guard$;

-- Coach B's eight annual collective series; preserve independent counters.
with coach as (
  select id from public.profiles where lower(email)='coachb@gmail.com' and role='coach' and archived_at is null
), desired(title,audience,weekday,start_time,end_time,target_sessions,court_count) as (
  values
    ('Cours collectifs adultes · Lundi','adultes',1,time '18:00',time '21:00',28,null::smallint),
    ('Cours collectifs adultes · Mardi midi','adultes',2,time '12:15',time '13:45',28,null::smallint),
    ('Cours collectifs adultes · Mardi 17 h 30','adultes',2,time '17:30',time '19:00',28,null::smallint),
    ('Cours collectifs adultes · Mardi 19 h','adultes',2,time '19:00',time '20:30',28,3::smallint),
    ('Cours collectifs enfants · Mercredi','enfants',3,time '09:30',time '18:00',30,null::smallint),
    ('Cours collectifs adultes · Mercredi','adultes',3,time '18:00',time '19:30',28,null::smallint),
    ('Cours collectifs adultes · Jeudi','adultes',4,time '18:00',time '19:30',28,null::smallint),
    ('Cours collectifs enfants · Samedi','enfants',6,time '09:30',time '13:30',30,null::smallint)
)
insert into public.group_course_series
  (coach_id,title,audience,weekday,start_time,end_time,court_number,court_count,shared_activity_id,target_sessions,theme,season_start,season_end,active)
select c.id,d.title,d.audience,d.weekday,d.start_time,d.end_time,null,d.court_count,
       case when d.weekday=2 and d.start_time=time '19:00' then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid else null end,
       d.target_sessions,'',date '2026-09-14',date '2027-06-20',true
from coach c cross join desired d
where not exists (
  select 1 from public.group_course_series s
  where s.coach_id=c.id and s.audience=d.audience and s.weekday=d.weekday
    and s.start_time=d.start_time and s.end_time=d.end_time
);

-- Normalize the three Coach A court rows into one shared activity with three courts.
update public.group_course_series s
set court_number=null,court_count=1,
    shared_activity_id=case
      when s.audience='adultes' and s.weekday=2 and s.start_time=time '17:30' and s.end_time=time '20:30'
      then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid else null end
from public.profiles p
where p.id=s.coach_id and lower(p.email)='coacha@gmail.com' and p.role='coach';

update public.group_course_series s
set court_number=null,
    court_count=case when s.audience='adultes' and s.weekday=2 and s.start_time=time '19:00' and s.end_time=time '20:30' then 3 else null end,
    shared_activity_id=case when s.audience='adultes' and s.weekday=2 and s.start_time=time '19:00' and s.end_time=time '20:30' then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid else null end
from public.profiles p
where p.id=s.coach_id and lower(p.email)='coachb@gmail.com' and p.role='coach';

-- Split Coach B's old 17:30–20:30 Tuesday occupation into the validated
-- 17:30–19:00 block and the 19:00–20:30 shared three-court activity.
insert into public.group_sessions
  (coach_id,title,theme,session_date,start_time,end_time,court_number,audience,status,source_week,series_id,court_count,shared_activity_id)
select g.coach_id,g.title,g.theme,g.session_date,time '19:00',time '20:30',null,g.audience,g.status,
       g.source_week,s.id,3,'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
from public.group_sessions g
join public.profiles p on p.id=g.coach_id
join public.group_course_series s on s.coach_id=g.coach_id
  and s.audience=g.audience and s.weekday=2 and s.start_time=time '19:00' and s.end_time=time '20:30'
where lower(p.email)='coachb@gmail.com' and p.role='coach'
  and extract(isodow from g.session_date)::int=2
  and g.start_time=time '17:30' and g.end_time=time '20:30'
  and g.status in ('scheduled','completed')
  and not exists (
    select 1 from public.group_sessions existing
    where existing.coach_id=g.coach_id and existing.session_date=g.session_date
      and existing.start_time=time '19:00' and existing.end_time=time '20:30'
      and existing.audience=g.audience and existing.status=g.status
  );

-- Shorten the original Coach B block, then link all occurrences to their series.
update public.group_sessions g
set end_time=time '19:00',court_number=null,court_count=null,shared_activity_id=null,
    series_id=s.id
from public.profiles p
join public.group_course_series s on s.coach_id=p.id and s.audience='adultes'
  and s.weekday=2 and s.start_time=time '17:30' and s.end_time=time '19:00'
where p.id=g.coach_id and lower(p.email)='coachb@gmail.com'
  and extract(isodow from g.session_date)::int=2
  and g.start_time=time '17:30' and g.end_time=time '20:30'
  and g.status in ('scheduled','completed');

update public.group_sessions g
set series_id=s.id,court_number=null,
    court_count=case when s.weekday=2 and s.start_time=time '19:00' and s.end_time=time '20:30' then 3 else null end,
    shared_activity_id=case when s.weekday=2 and s.start_time=time '19:00' and s.end_time=time '20:30' then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid else null end
from public.profiles p
join public.group_course_series s on s.coach_id=p.id
where p.id=g.coach_id and lower(p.email)='coachb@gmail.com'
  and p.role='coach' and g.audience=s.audience
  and extract(isodow from g.session_date)::int=s.weekday
  and g.start_time=s.start_time and g.end_time=s.end_time;

-- Coach A has 18 independent series; each row consumes one court. The three
-- Tuesday rows share an activity ID with Margaux so they count as three, not six.
update public.group_sessions g
set court_number=null,court_count=1,
    shared_activity_id=case
      when g.audience='adultes' and extract(isodow from g.session_date)::int=2
       and g.start_time=time '17:30' and g.end_time=time '20:30'
      then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid else null end
from public.profiles p
where p.id=g.coach_id and lower(p.email)='coacha@gmail.com' and p.role='coach';

-- Keep the player's chosen court for private bookings and individual sessions.
update public.booking_requests set court_count=1;
update public.training_sessions set court_count=1;

-- Synchronize all occupancy rows, preserving court_number for private bookings.
update public.shared_court_occupancy o
set court_number=null,court_count=g.court_count,shared_activity_id=g.shared_activity_id,audience=g.audience
from public.group_sessions g
where o.source_kind='group_session' and o.source_id=g.id;

insert into public.shared_court_occupancy
  (coach_id,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,source_kind,source_id,status)
select g.coach_id,g.session_date,g.start_time,g.end_time,null,g.court_count,g.shared_activity_id,g.audience,
       'group_session',g.id,case when g.status='completed' then 'completed' else 'scheduled' end
from public.group_sessions g where g.status in ('scheduled','completed')
on conflict (source_kind,source_id) do update set
  coach_id=excluded.coach_id,session_date=excluded.session_date,start_time=excluded.start_time,
  end_time=excluded.end_time,court_number=null,court_count=excluded.court_count,
  shared_activity_id=excluded.shared_activity_id,audience=excluded.audience,status=excluded.status;

update public.shared_court_occupancy o
set court_count=1,audience=null,shared_activity_id=null,court_number=b.court_number
from public.booking_requests b
where o.source_kind='booking' and o.source_id=b.id;

insert into public.shared_court_occupancy
  (coach_id,session_date,start_time,end_time,court_number,court_count,audience,source_kind,source_id,status)
select b.coach_id,b.session_date,b.start_time,b.start_time+make_interval(mins=>b.duration_minutes),
       b.court_number,1,null,'booking',b.id,b.status
from public.booking_requests b where b.status in ('pending','accepted')
on conflict (source_kind,source_id) do update set
  coach_id=excluded.coach_id,session_date=excluded.session_date,start_time=excluded.start_time,
  end_time=excluded.end_time,court_number=excluded.court_number,court_count=1,
  audience=null,status=excluded.status;

update public.shared_court_occupancy o
set court_count=1,audience=null,shared_activity_id=null,court_number=s.court_number
from public.training_sessions s
where o.source_kind='private_session' and o.source_id=s.id;

insert into public.shared_court_occupancy
  (coach_id,session_date,start_time,end_time,court_number,court_count,audience,source_kind,source_id,status)
select s.created_by,s.session_date,s.session_time,s.session_time+make_interval(mins=>coalesce(s.duration_minutes,60)),
       s.court_number,1,null,'private_session',s.id,'scheduled'
from public.training_sessions s
where s.session_time is not null
  and lower(coalesce(s.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled')
on conflict (source_kind,source_id) do update set
  coach_id=excluded.coach_id,session_date=excluded.session_date,start_time=excluded.start_time,
  end_time=excluded.end_time,court_number=excluded.court_number,court_count=1,
  audience=null,status=excluded.status;



-- Install capacity guards only after the existing schedules have been normalized.
drop trigger if exists group_course_series_no_court_assignment on public.group_course_series;
create trigger group_course_series_no_court_assignment
before insert or update on public.group_course_series
for each row execute function private.clear_group_course_court_assignment();

drop trigger if exists guard_group_shared_court_capacity on public.group_sessions;
create trigger guard_group_shared_court_capacity
before insert or update on public.group_sessions
for each row execute function private.guard_group_shared_court_capacity();

drop trigger if exists guard_training_shared_court_capacity on public.training_sessions;
create trigger guard_training_shared_court_capacity
before insert or update on public.training_sessions
for each row execute function private.guard_training_shared_court_capacity();

-- Keep the existing sync triggers, recreating them idempotently against the
-- updated trigger functions.
drop trigger if exists trg_sync_group_shared_court_occupancy on public.group_sessions;
create trigger trg_sync_group_shared_court_occupancy
after insert or delete or update on public.group_sessions
for each row execute function public.sync_group_shared_court_occupancy();

drop trigger if exists trg_sync_booking_shared_court_occupancy on public.booking_requests;
create trigger trg_sync_booking_shared_court_occupancy
after insert or delete or update on public.booking_requests
for each row execute function public.sync_booking_shared_court_occupancy();

drop trigger if exists trg_sync_training_shared_court_occupancy on public.training_sessions;
create trigger trg_sync_training_shared_court_occupancy
after insert or delete or update on public.training_sessions
for each row execute function public.sync_training_shared_court_occupancy();

revoke all on function private.max_club_court_occupancy(timestamp without time zone,timestamp without time zone,text,uuid,smallint) from public,anon,authenticated;
revoke all on function private.max_club_court_occupancy(timestamp without time zone,timestamp without time zone,text,uuid,smallint,uuid,uuid) from public,anon,authenticated;
revoke all on function private.guard_group_shared_court_capacity() from public,anon,authenticated;
revoke all on function private.guard_training_shared_court_capacity() from public,anon,authenticated;
revoke all on function private.clear_group_course_court_assignment() from public,anon,authenticated;
revoke all on function public.sync_group_shared_court_occupancy() from public,anon,authenticated;
revoke all on function public.sync_booking_shared_court_occupancy() from public,anon,authenticated;
revoke all on function public.sync_training_shared_court_occupancy() from public,anon,authenticated;

revoke all on function private.get_club_court_capacity(date,date) from public,anon;
grant execute on function private.get_club_court_capacity(date,date) to authenticated;
revoke all on function public.get_club_court_capacity(date,date) from public,anon;
grant execute on function public.get_club_court_capacity(date,date) to authenticated;

comment on function public.get_club_court_capacity(date,date) is
  'Returns the four-court aggregate availability per half-hour, deduplicating co-coached shared activities.';



do $verify$
declare
  v_a uuid;
  v_b uuid;
  v_count integer;
begin
  select id into v_a from public.profiles where lower(email)='coacha@gmail.com' and role='coach' and archived_at is null;
  select id into v_b from public.profiles where lower(email)='coachb@gmail.com' and role='coach' and archived_at is null;

  select count(*) into v_count from public.group_course_series where coach_id=v_b;
  if v_count<>8 then raise exception 'Expected 8 Margaux series, found %.',v_count; end if;

  select count(*) into v_count from public.group_sessions where coach_id=v_b;
  if v_count<>249 then raise exception 'Expected 249 Margaux occurrences including cancellations, found %.',v_count; end if;

  select count(*) into v_count from public.group_sessions where coach_id=v_b and status in ('scheduled','completed') and series_id is null;
  if v_count<>0 then raise exception 'Margaux has % active occurrences without a series.',v_count; end if;

  select count(*) into v_count from public.group_sessions where coach_id=v_b
    and extract(isodow from session_date)::int=2 and start_time=time '17:30' and end_time=time '19:00' and status='scheduled';
  if v_count<>32 then raise exception 'Expected 32 Margaux Tuesday 17:30–19:00 occurrences, found %.',v_count; end if;

  select count(*) into v_count from public.group_sessions where coach_id=v_b
    and extract(isodow from session_date)::int=2 and start_time=time '19:00' and end_time=time '20:30' and status='scheduled';
  if v_count<>32 then raise exception 'Expected 32 Margaux Tuesday 19:00–20:30 occurrences, found %.',v_count; end if;

  select count(*) into v_count from public.group_sessions where coach_id=v_a and shared_activity_id='a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
    and extract(isodow from session_date)::int=2 and start_time=time '17:30' and end_time=time '20:30' and status='scheduled';
  if v_count<>96 then raise exception 'Expected 96 Axel shared activity occurrences (3 courts × 32), found %.',v_count; end if;

  select count(*) into v_count from public.group_sessions where coach_id=v_b and shared_activity_id='a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
    and extract(isodow from session_date)::int=2 and start_time=time '19:00' and end_time=time '20:30' and status='scheduled' and court_count=3;
  if v_count<>32 then raise exception 'Expected 32 Margaux shared activity occurrences with 3 courts, found %.',v_count; end if;

  select count(*) into v_count from public.shared_court_occupancy where coach_id=v_b and source_kind='group_session';
  if v_count<>247 then raise exception 'Expected 247 active Margaux occupancy rows, found %.',v_count; end if;
end;
$verify$;
