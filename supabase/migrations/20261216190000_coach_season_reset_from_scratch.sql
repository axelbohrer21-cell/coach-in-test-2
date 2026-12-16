-- Coach In: each new season starts with an empty private and collective schedule.
-- Existing availability and series remain attached to the current season; no historical rows are deleted.
create or replace function private.coach_season_start(p_date date)
returns date language plpgsql immutable set search_path = '' as $$
declare v_year integer:=extract(year from p_date)::integer; v_first date; v_start date;
begin
 v_first:=make_date(v_year,9,1);
 v_start:=v_first+((8-extract(isodow from v_first)::integer+7)%7)+7;
 if p_date<v_start then
  v_year:=v_year-1; v_first:=make_date(v_year,9,1);
  v_start:=v_first+((8-extract(isodow from v_first)::integer+7)%7)+7;
 end if;
 return v_start;
end; $$;
create or replace function private.coach_season_end(p_start date)
returns date language sql immutable set search_path = '' as $$
 select make_date(extract(year from p_start)::integer+1,6,1)
  +((7-extract(isodow from make_date(extract(year from p_start)::integer+1,6,1))::integer)%7)+14;
$$;
alter table public.coach_weekly_availability add column if not exists season_start date;
update public.coach_weekly_availability set season_start=private.coach_season_start(created_at::date) where season_start is null;
alter table public.coach_weekly_availability alter column season_start set default private.coach_season_start(current_date), alter column season_start set not null;
alter table public.group_course_series alter column season_start set default private.coach_season_start(current_date), alter column season_end set default private.coach_season_end(private.coach_season_start(current_date));
create index if not exists coach_weekly_availability_coach_season_day_idx on public.coach_weekly_availability(coach_id,season_start,weekday,active);
create index if not exists group_course_series_coach_season_idx on public.group_course_series(coach_id,season_start,active);
drop policy if exists coach_weekly_availability_select_coach_or_linked_player on public.coach_weekly_availability;
create policy coach_weekly_availability_select_coach_or_linked_player on public.coach_weekly_availability for select to authenticated using (
 (coach_id=(select auth.uid()) and private.is_coach())
 or (active and season_start=private.coach_season_start(current_date) and private.is_player()
  and exists(select 1 from public.coach_players cp where cp.coach_id=coach_weekly_availability.coach_id and cp.player_id=(select auth.uid())))
);
create or replace function private.enforce_booking_current_season_availability()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.status not in ('pending','accepted') then return new; end if;
 if not exists(select 1 from public.coach_weekly_availability a
  where a.coach_id=new.coach_id and a.season_start=private.coach_season_start(new.session_date)
   and a.weekday=extract(isodow from new.session_date)::smallint and a.active=true
   and a.start_time<=new.start_time
   and a.end_time>=(new.start_time+make_interval(mins=>new.duration_minutes))
   and (a.court_number is null or a.court_number=new.court_number)) then
  raise exception 'Ce créneau ne fait pas partie des disponibilités du coach pour cette saison.';
 end if;
 return new;
end; $$;
revoke all on function private.enforce_booking_current_season_availability() from public,anon,authenticated;
drop trigger if exists booking_requests_current_season_availability on public.booking_requests;
create trigger booking_requests_current_season_availability before insert or update of coach_id,session_date,start_time,duration_minutes,court_number,status
on public.booking_requests for each row execute function private.enforce_booking_current_season_availability();
