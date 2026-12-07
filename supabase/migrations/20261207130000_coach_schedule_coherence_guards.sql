-- Protect recurring availability from malformed or overlapping changes.
create or replace function public.guard_coach_weekly_availability_write()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.coach_id <> old.coach_id then raise exception 'Un créneau ne peut pas être transféré vers un autre coach.'; end if;
  if new.weekday not between 1 and 6 then raise exception 'Les disponibilités récurrentes sont autorisées du lundi au samedi.'; end if;
  if new.start_time < time '08:00' or new.end_time > time '22:00' or new.end_time <= new.start_time then raise exception 'Les horaires doivent être compris entre 8 h et 22 h et la fin après le début.'; end if;
  if mod((extract(hour from new.start_time)::integer * 60 + extract(minute from new.start_time)::integer),30) <> 0 or mod((extract(hour from new.end_time)::integer * 60 + extract(minute from new.end_time)::integer),30) <> 0 then raise exception 'Les horaires doivent respecter des pas de 30 minutes.'; end if;
  if new.court_number is not null and new.court_number not between 1 and 4 then raise exception 'Terrain invalide : choisis un terrain de 1 à 4.'; end if;
  if new.active and exists (select 1 from public.coach_weekly_availability a where a.coach_id=new.coach_id and a.weekday=new.weekday and a.active and a.id<>new.id and (new.court_number is null or a.court_number is null or a.court_number=new.court_number) and new.start_time<a.end_time and new.end_time>a.start_time) then raise exception 'Cette plage chevauche déjà une disponibilité publiée sur un terrain commun.'; end if;
  return new;
end;
$$;
drop trigger if exists coach_weekly_availability_guard_write on public.coach_weekly_availability;
create trigger coach_weekly_availability_guard_write before insert or update on public.coach_weekly_availability for each row execute function public.guard_coach_weekly_availability_write();

-- Do not remove or shorten the only published availability covering an active booking.
create or replace function public.guard_coach_weekly_availability_commitments()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_coach_id uuid;
begin
  v_coach_id := case when tg_op='DELETE' then old.coach_id else new.coach_id end;
  if exists (select 1 from public.booking_requests b where b.coach_id=v_coach_id and b.session_date >= (now() at time zone 'Europe/Paris')::date and b.status in ('pending','accepted','confirmed') and not exists (select 1 from public.coach_weekly_availability a where a.coach_id=b.coach_id and a.active and a.weekday=extract(isodow from b.session_date)::smallint and a.start_time<=b.start_time and a.end_time>=b.start_time+make_interval(mins=>b.duration_minutes) and (a.court_number is null or a.court_number=b.court_number))) then raise exception 'Modification refusée : une demande ou réservation active ne serait plus couverte par tes disponibilités.'; end if;
  return null;
end;
$$;
drop trigger if exists coach_weekly_availability_guard_commitments on public.coach_weekly_availability;
create trigger coach_weekly_availability_guard_commitments after update or delete on public.coach_weekly_availability for each row execute function public.guard_coach_weekly_availability_commitments();

-- A one-off absence may not overlap an already established commitment.
create or replace function public.guard_coach_unavailability_write()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_start timestamp without time zone; v_end timestamp without time zone;
begin
  v_start:=timezone('Europe/Paris',new.starts_at); v_end:=timezone('Europe/Paris',new.ends_at);
  if new.starts_at<=now() or v_end<=v_start or v_start::date<>v_end::date then raise exception 'Le blocage doit être futur et rester sur une seule journée.'; end if;
  if v_start::time<time '08:00' or v_end::time>time '22:00' then raise exception 'Les blocages doivent être compris entre 8 h et 22 h.'; end if;
  if mod((extract(hour from v_start)::integer*60+extract(minute from v_start)::integer),30)<>0 or mod((extract(hour from v_end)::integer*60+extract(minute from v_end)::integer),30)<>0 then raise exception 'Les blocages doivent respecter des pas de 30 minutes.'; end if;
  if exists (select 1 from public.booking_requests b where b.coach_id=new.coach_id and b.session_date=v_start::date and b.status in ('pending','accepted','confirmed') and v_start<b.session_date+b.start_time+make_interval(mins=>b.duration_minutes) and v_end>b.session_date+b.start_time) then raise exception 'Blocage refusé : une demande ou réservation de cours particulier occupe déjà ce créneau.'; end if;
  if exists (select 1 from public.training_sessions s where s.created_by=new.coach_id and s.session_date=v_start::date and coalesce(s.status,'') not in ('cancelled','canceled','annulé','annulee','annulée','completed','done','terminé','termine','rejected') and v_start<s.session_date+coalesce(s.session_time,time '00:00')+make_interval(mins=>s.duration_minutes) and v_end>s.session_date+coalesce(s.session_time,time '00:00')) then raise exception 'Blocage refusé : un cours particulier est déjà planifié.'; end if;
  if exists (select 1 from public.group_sessions g where g.coach_id=new.coach_id and g.session_date=v_start::date and coalesce(g.status,'') not in ('cancelled','canceled','annulé','annulee','annulée','rejected') and v_start<g.session_date+g.end_time and v_end>g.session_date+g.start_time) then raise exception 'Blocage refusé : un cours collectif est déjà programmé.'; end if;
  if exists (select 1 from public.coach_unavailability u where u.coach_id=new.coach_id and u.id<>new.id and new.starts_at<u.ends_at and new.ends_at>u.starts_at) then raise exception 'Ce blocage chevauche une indisponibilité déjà enregistrée.'; end if;
  return new;
end;
$$;
drop trigger if exists coach_unavailability_guard_write on public.coach_unavailability;
create trigger coach_unavailability_guard_write before insert or update on public.coach_unavailability for each row execute function public.guard_coach_unavailability_write();
