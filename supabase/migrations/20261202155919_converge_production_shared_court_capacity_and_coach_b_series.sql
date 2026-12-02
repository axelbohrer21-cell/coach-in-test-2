-- Production convergence: four-court occupancy model + Coach B annual series.
-- Additive, guarded and re-runnable. No weekly availability rows or player-coach links are changed.

alter table public.group_course_series
  add column if not exists court_count smallint default 1,
  add column if not exists shared_activity_id uuid;
alter table public.group_course_series alter column court_count drop not null;
alter table public.group_course_series alter column court_number drop not null;

alter table public.group_sessions
  add column if not exists court_count smallint,
  add column if not exists shared_activity_id uuid;
alter table public.group_sessions alter column court_count drop not null;
alter table public.group_sessions alter column court_count drop default;

alter table public.shared_court_occupancy
  add column if not exists court_count smallint,
  add column if not exists audience text,
  add column if not exists shared_activity_id uuid;
alter table public.shared_court_occupancy alter column court_count drop not null;
alter table public.shared_court_occupancy alter column court_count drop default;

alter table public.booking_requests
  add column if not exists court_count smallint not null default 1;
alter table public.training_sessions
  add column if not exists court_count smallint not null default 1;

alter table public.group_course_series drop constraint if exists group_course_series_court_count_check;
alter table public.group_course_series add constraint group_course_series_court_count_check
  check (court_count between 1 and 4 or court_count is null);
alter table public.group_sessions drop constraint if exists group_sessions_court_count_check;
alter table public.group_sessions add constraint group_sessions_court_count_check
  check (court_count between 1 and 4 or court_count is null);
alter table public.shared_court_occupancy drop constraint if exists shared_court_occupancy_court_count_check;
alter table public.shared_court_occupancy add constraint shared_court_occupancy_court_count_check
  check (court_count between 1 and 4 or court_count is null);
alter table public.booking_requests drop constraint if exists booking_requests_court_count_check;
alter table public.booking_requests add constraint booking_requests_court_count_check
  check (court_count between 1 and 4);
alter table public.training_sessions drop constraint if exists training_sessions_court_count_check;
alter table public.training_sessions add constraint training_sessions_court_count_check
  check (court_count between 1 and 4);

create index if not exists idx_shared_court_occupancy_shared_activity
  on public.shared_court_occupancy(shared_activity_id)
  where shared_activity_id is not null;

-- Production's older RPC omits court_count/source_kind; drop wrappers before changing OUT columns.
drop function if exists public.get_player_other_coach_occupancy(date,date);
drop function if exists private.get_player_other_coach_occupancy(date,date);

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
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION private.get_player_other_coach_occupancy(p_start_date date, p_end_date date)
 RETURNS TABLE(session_date date, start_time time without time zone, end_time time without time zone, court_number smallint, court_count smallint, source_kind text, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION private.max_club_court_occupancy(p_start timestamp without time zone, p_end timestamp without time zone, p_exclude_source_kind text, p_exclude_source_id uuid, p_add_group_count smallint)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.max_club_court_occupancy(
    p_start,p_end,p_exclude_source_kind,p_exclude_source_id,p_add_group_count,null,null
  );
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.get_club_court_capacity(p_start_date date, p_end_date date)
 RETURNS TABLE(session_date date, slot_start time without time zone, occupied_courts integer, available_courts integer, capacity_known boolean, shared_plateau boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select * from private.get_club_court_capacity(p_start_date,p_end_date);
$function$;

CREATE OR REPLACE FUNCTION public.get_player_other_coach_occupancy(p_start_date date, p_end_date date)
 RETURNS TABLE(session_date date, start_time time without time zone, end_time time without time zone, court_number smallint, court_count smallint, source_kind text, status text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select * from private.get_player_other_coach_occupancy(p_start_date,p_end_date);
$function$;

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
$function$;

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
$function$;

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
$function$;

grant usage on schema private to authenticated;

revoke all on function private.clear_group_course_court_assignment() from public,anon,authenticated;
revoke all on function private.get_club_court_capacity(date,date) from public,anon;
grant execute on function private.get_club_court_capacity(date,date) to authenticated;
revoke all on function private.get_player_other_coach_occupancy(date,date) from public,anon;
grant execute on function private.get_player_other_coach_occupancy(date,date) to authenticated;
revoke all on function private.guard_group_shared_court_capacity() from public,anon,authenticated;
revoke all on function private.guard_training_shared_court_capacity() from public,anon,authenticated;
revoke all on function private.max_club_court_occupancy(timestamp without time zone,timestamp without time zone,text,uuid,smallint) from public,anon,authenticated;
revoke all on function private.max_club_court_occupancy(timestamp without time zone,timestamp without time zone,text,uuid,smallint,uuid,uuid) from public,anon,authenticated;
revoke all on function public.get_club_court_capacity(date,date) from public,anon;
grant execute on function public.get_club_court_capacity(date,date) to authenticated;
revoke all on function public.get_player_other_coach_occupancy(date,date) from public,anon;
grant execute on function public.get_player_other_coach_occupancy(date,date) to authenticated;
revoke all on function public.sync_booking_shared_court_occupancy() from public,anon,authenticated;
revoke all on function public.sync_group_shared_court_occupancy() from public,anon,authenticated;
revoke all on function public.sync_training_shared_court_occupancy() from public,anon,authenticated;

-- Preserve existing data and only backfill the eight Coach B series if they are absent.
do $data$
declare
  v_axel uuid;
  v_margaux uuid;
  v_series_count integer;
  v_old_tuesday_count integer;
  v_inserted integer;
begin
  select count(*) into v_series_count
  from public.profiles where role='coach' and lower(email)='coachb@gmail.com';
  if v_series_count<>1 then
    raise exception 'Expected exactly one active Coach B profile, found %.',v_series_count;
  end if;
  select id into v_margaux from public.profiles
  where role='coach' and lower(email)='coachb@gmail.com';

  select count(*) into v_series_count
  from public.profiles where role='coach' and lower(email)='coacha@gmail.com';
  if v_series_count<>1 then
    raise exception 'Expected exactly one active Coach A profile, found %.',v_series_count;
  end if;
  select id into v_axel from public.profiles
  where role='coach' and lower(email)='coacha@gmail.com';

  select count(*) into v_series_count
  from public.group_course_series where coach_id=v_margaux;

  if v_series_count=0 then
    select count(*) into v_old_tuesday_count
    from public.group_sessions
    where coach_id=v_margaux and audience='adultes'
      and session_date between date '2026-09-14' and date '2027-06-20'
      and extract(isodow from session_date)=2
      and start_time=time '17:30' and end_time=time '20:30'
      and status='scheduled';
    if v_old_tuesday_count<>32 then
      raise exception 'Expected 32 original Coach B Tuesday evening rows before split, found %.',v_old_tuesday_count;
    end if;

    insert into public.group_course_series
      (coach_id,title,audience,weekday,start_time,end_time,court_number,target_sessions,theme,season_start,season_end,active,court_count,shared_activity_id)
    values
      (v_margaux,'Cours collectifs adultes · Lundi','adultes',1,time '18:00',time '21:00',null,28,'',date '2026-09-14',date '2027-06-20',true,null,null),
      (v_margaux,'Cours collectifs adultes · Mardi midi','adultes',2,time '12:15',time '13:45',null,28,'',date '2026-09-14',date '2027-06-20',true,null,null),
      (v_margaux,'Cours collectifs adultes · Mardi 17 h 30','adultes',2,time '17:30',time '19:00',null,28,'',date '2026-09-14',date '2027-06-20',true,null,null),
      (v_margaux,'Cours collectifs adultes · Mardi 19 h','adultes',2,time '19:00',time '20:30',null,28,'',date '2026-09-14',date '2027-06-20',true,3,'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid),
      (v_margaux,'Cours collectifs enfants · Mercredi','enfants',3,time '09:30',time '18:00',null,30,'',date '2026-09-14',date '2027-06-20',true,null,null),
      (v_margaux,'Cours collectifs adultes · Mercredi','adultes',3,time '18:00',time '19:30',null,28,'',date '2026-09-14',date '2027-06-20',true,null,null),
      (v_margaux,'Cours collectifs adultes · Jeudi','adultes',4,time '18:00',time '19:30',null,28,'',date '2026-09-14',date '2027-06-20',true,null,null),
      (v_margaux,'Cours collectifs enfants · Samedi','enfants',6,time '09:30',time '13:30',null,30,'',date '2026-09-14',date '2027-06-20',true,null,null);

    -- Split only the 32 Tuesday rows that are currently one 17:30–20:30 block.
    update public.group_sessions g
    set end_time=time '19:00',
        series_id=s.id,
        court_number=null,
        court_count=null,
        shared_activity_id=null
    from public.group_course_series s
    where g.coach_id=v_margaux and s.coach_id=v_margaux
      and g.audience='adultes' and g.session_date between date '2026-09-14' and date '2027-06-20'
      and extract(isodow from g.session_date)=2
      and g.start_time=time '17:30' and g.end_time=time '20:30'
      and s.weekday=2 and s.start_time=time '17:30' and s.end_time=time '19:00';

    insert into public.group_sessions
      (coach_id,title,theme,session_date,start_time,end_time,court_number,audience,status,source_week,created_at,series_id,court_count,shared_activity_id)
    select g.coach_id,g.title,g.theme,g.session_date,time '19:00',time '20:30',null,g.audience,g.status,
           g.source_week,g.created_at,s.id,3,'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
    from public.group_sessions g
    join public.group_course_series s
      on s.coach_id=v_margaux and s.weekday=2
     and s.start_time=time '19:00' and s.end_time=time '20:30'
     and s.audience='adultes'
    where g.coach_id=v_margaux and g.audience='adultes'
      and extract(isodow from g.session_date)=2
      and g.start_time=time '17:30' and g.end_time=time '19:00'
      and g.series_id is not null
      and not exists (
        select 1 from public.group_sessions x
        where x.coach_id=v_margaux and x.session_date=g.session_date
          and x.start_time=time '19:00' and x.end_time=time '20:30'
          and x.audience='adultes'
      );
    get diagnostics v_inserted = row_count;
    if v_inserted<>32 then
      raise exception 'Expected to create 32 Coach B Tuesday 19:00–20:30 rows, created %.',v_inserted;
    end if;

    -- Link all remaining Coach B occurrences to their exact annual series.
    update public.group_sessions g
    set series_id=s.id
    from public.group_course_series s
    where g.coach_id=v_margaux and s.coach_id=v_margaux
      and g.series_id is null
      and g.audience=s.audience
      and extract(isodow from g.session_date)=s.weekday
      and g.start_time=s.start_time and g.end_time=s.end_time
      and g.session_date between s.season_start and s.season_end;

    -- Tuesday co-coaching consumes three courts once, despite four coach rows.
    update public.group_course_series s
    set court_count=3,shared_activity_id='a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
    where s.coach_id=v_margaux and s.weekday=2
      and s.start_time=time '19:00' and s.end_time=time '20:30';

    update public.group_sessions g
    set court_count=case
          when extract(isodow from g.session_date)=2 and g.start_time=time '19:00' and g.end_time=time '20:30' then 3
          else null end,
        shared_activity_id=case
          when extract(isodow from g.session_date)=2 and g.start_time=time '19:00' and g.end_time=time '20:30'
          then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
          else null end,
        court_number=null
    where g.coach_id=v_margaux;

    -- Coach A rows each represent one court; the Tuesday evening activity is shared.
    update public.group_course_series s
    set court_count=1,
        shared_activity_id=case
          when s.weekday=2 and s.audience='adultes' and s.start_time=time '17:30' and s.end_time=time '20:30'
          then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
          else null end,
        court_number=null
    where s.coach_id=v_axel;

    update public.group_sessions g
    set court_count=1,
        shared_activity_id=case
          when extract(isodow from g.session_date)=2 and g.audience='adultes'
           and g.start_time=time '17:30' and g.end_time=time '20:30'
          then 'a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
          else null end,
        court_number=null
    where g.coach_id=v_axel and (g.series_id is not null or g.court_number is not null);

    -- Any other explicitly assigned court is one known court; unknown remains NULL.
    update public.group_sessions
    set court_count=1,court_number=null
    where coach_id not in (v_axel,v_margaux) and court_number between 1 and 4;

  elsif v_series_count<>8 then
    raise exception 'Partial Coach B series state: expected 0 or 8 series, found %.',v_series_count;
  end if;
end;
$data$;

-- Rebuild the occupancy ledger from canonical source rows without deleting historical source data.
insert into public.shared_court_occupancy
  (coach_id,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,source_kind,source_id,status)
select g.coach_id,g.session_date,g.start_time,g.end_time,null,g.court_count,g.shared_activity_id,g.audience,
       'group_session',g.id,case when g.status='completed' then 'completed' else 'scheduled' end
from public.group_sessions g
where g.status in ('scheduled','completed')
on conflict (source_kind,source_id) do update set
  coach_id=excluded.coach_id,session_date=excluded.session_date,start_time=excluded.start_time,end_time=excluded.end_time,
  court_number=null,court_count=excluded.court_count,shared_activity_id=excluded.shared_activity_id,
  audience=excluded.audience,status=excluded.status;

delete from public.shared_court_occupancy o
where o.source_kind='group_session'
  and not exists (select 1 from public.group_sessions g where g.id=o.source_id and g.status in ('scheduled','completed'));

insert into public.shared_court_occupancy
  (coach_id,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,source_kind,source_id,status)
select b.coach_id,b.session_date,b.start_time,b.start_time+make_interval(mins=>b.duration_minutes),
       b.court_number,1,null,null,'booking',b.id,b.status
from public.booking_requests b where b.status in ('pending','accepted')
on conflict (source_kind,source_id) do update set
  coach_id=excluded.coach_id,session_date=excluded.session_date,start_time=excluded.start_time,end_time=excluded.end_time,
  court_number=excluded.court_number,court_count=1,shared_activity_id=null,audience=null,status=excluded.status;

delete from public.shared_court_occupancy o
where o.source_kind='booking'
  and not exists (select 1 from public.booking_requests b where b.id=o.source_id and b.status in ('pending','accepted'));

insert into public.shared_court_occupancy
  (coach_id,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,source_kind,source_id,status)
select s.created_by,s.session_date,s.session_time,s.session_time+make_interval(mins=>coalesce(s.duration_minutes,60)),
       s.court_number,1,null,null,'private_session',s.id,'scheduled'
from public.training_sessions s
where s.session_time is not null
  and lower(coalesce(s.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled')
on conflict (source_kind,source_id) do update set
  coach_id=excluded.coach_id,session_date=excluded.session_date,start_time=excluded.start_time,end_time=excluded.end_time,
  court_number=excluded.court_number,court_count=1,shared_activity_id=null,audience=null,status=excluded.status;

delete from public.shared_court_occupancy o
where o.source_kind='private_session'
  and not exists (
    select 1 from public.training_sessions s
    where s.id=o.source_id and s.session_time is not null
      and lower(coalesce(s.status,'')) not in ('annulée','annulee','annule','annulé','cancelled','canceled')
  );

-- Install the capacity guards only after the historical rows have been normalized.
drop trigger if exists group_course_series_no_court_assignment on public.group_course_series;
create trigger group_course_series_no_court_assignment
before insert or update of court_number on public.group_course_series
for each row execute function private.clear_group_course_court_assignment();

drop trigger if exists guard_group_shared_court_capacity on public.group_sessions;
create trigger guard_group_shared_court_capacity
before insert or update on public.group_sessions
for each row execute function private.guard_group_shared_court_capacity();

drop trigger if exists guard_training_shared_court_capacity on public.training_sessions;
create trigger guard_training_shared_court_capacity
before insert or update on public.training_sessions
for each row execute function private.guard_training_shared_court_capacity();

-- Fail the migration if the production Tuesday co-coaching block was not normalized exactly.
do $verify$
declare
  v_margaux uuid;
  v_axel uuid;
  v_series integer;
  v_sessions integer;
  v_shared integer;
  v_capacity integer;
begin
  select id into v_margaux from public.profiles where role='coach' and lower(email)='coachb@gmail.com';
  select id into v_axel from public.profiles where role='coach' and lower(email)='coacha@gmail.com';
  select count(*) into v_series from public.group_course_series where coach_id=v_margaux;
  select count(*) into v_sessions from public.group_sessions where coach_id=v_margaux;
  select count(*) into v_shared
  from public.shared_court_occupancy
  where shared_activity_id='a7c3d9e1-4b62-4f80-9a15-2e6c8b0d7f31'::uuid
    and session_date between date '2026-09-14' and date '2027-06-20';
  if v_series<>8 then raise exception 'Coach B series mismatch: %.',v_series; end if;
  if v_sessions<>249 then raise exception 'Coach B occurrence count mismatch: %.',v_sessions; end if;
  if v_shared<>128 then raise exception 'Shared Tuesday occupancy mismatch: %.',v_shared; end if;
  if (select count(*) from public.group_sessions where coach_id=v_margaux and extract(isodow from session_date)=2 and start_time=time '17:30' and end_time=time '19:00')<>32
     or (select count(*) from public.group_sessions where coach_id=v_margaux and extract(isodow from session_date)=2 and start_time=time '19:00' and end_time=time '20:30')<>32 then
    raise exception 'Coach B Tuesday split mismatch.';
  end if;
  v_capacity:=private.max_club_court_occupancy(timestamp '2026-12-01 19:00',timestamp '2026-12-01 20:30',null,null,0::smallint,null,null);
  if v_capacity<>3 then raise exception 'Shared Tuesday capacity should be three courts, got %.',v_capacity; end if;
end;
$verify$;
