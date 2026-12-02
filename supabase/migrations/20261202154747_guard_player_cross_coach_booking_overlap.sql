-- Final server-side guard: one coach cannot deliver overlapping private
-- lessons or coach another activity at the same time, even on different courts.
-- The club-wide advisory lock also serializes requests across courts.
-- On TEST, use the four-court capacity function when present. On PRODUCTION,
-- where the capacity schema is not yet converged, fail closed for unassigned
-- shared occupations and enforce exact-court conflicts.

create or replace function private.guard_coach_booking_overlap()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_start timestamp;
  v_end timestamp;
  v_max integer;
  v_exclude_kind text;
  v_exclude_id uuid;
begin
  if new.status not in ('pending', 'accepted') then
    return new;
  end if;

  if new.session_date is null or new.start_time is null
     or new.duration_minutes not in (60, 90, 120)
     or new.coach_id is null then
    return new;
  end if;

  if new.court_number is null or new.court_number not between 1 and 4 then
    raise exception 'Terrain invalide : choisis un terrain entre 1 et 4.';
  end if;

  v_start := new.session_date + new.start_time;
  v_end := v_start + make_interval(mins => new.duration_minutes);

  perform pg_advisory_xact_lock(
    hashtextextended('club-courts:' || new.session_date::text, 0)
  );

  if exists (
    select 1
    from public.booking_requests b
    where b.id is distinct from new.id
      and b.coach_id = new.coach_id
      and b.session_date = new.session_date
      and b.status in ('pending', 'accepted')
      and (b.session_date + b.start_time) < v_end
      and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
  ) then
    raise exception 'Ce coach a déjà un cours particulier sur ce créneau.';
  end if;

  if exists (
    select 1
    from public.booking_requests b
    where b.id is distinct from new.id
      and b.player_id = new.player_id
      and b.session_date = new.session_date
      and b.status in ('pending', 'accepted')
      and (b.session_date + b.start_time) < v_end
      and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
  ) then
    raise exception 'Ce joueur a déjà un cours particulier réservé sur ce créneau avec un autre coach.';
  end if;

  if exists (
    select 1
    from public.training_sessions s
    where s.player_id = new.player_id
      and s.created_by is distinct from new.coach_id
      and s.session_date = new.session_date
      and lower(coalesce(s.status, '')) not in ('cancelled', 'canceled', 'annulé', 'annulee', 'annulée', 'completed', 'done', 'terminé', 'termine')
      and (s.session_date + coalesce(s.session_time, time '00:00')) < v_end
      and (s.session_date + coalesce(s.session_time, time '00:00')
           + make_interval(mins => coalesce(s.duration_minutes, 60))) > v_start
  ) then
    raise exception 'Ce joueur a déjà une séance planifiée avec un autre coach sur ce créneau.';
  end if;

  if exists (
    select 1
    from public.training_sessions s
    where s.created_by = new.coach_id
      and s.session_date = new.session_date
      and lower(coalesce(s.status, '')) not in ('cancelled', 'canceled', 'annulé', 'annulee', 'annulée')
      and (s.session_date + coalesce(s.session_time, time '00:00')) < v_end
      and (s.session_date + coalesce(s.session_time, time '00:00')
           + make_interval(mins => coalesce(s.duration_minutes, 60))) > v_start
  ) then
    raise exception 'Ce coach a déjà une séance sur ce créneau.';
  end if;

  if exists (
    select 1
    from public.group_sessions g
    where g.coach_id = new.coach_id
      and g.session_date = new.session_date
      and lower(coalesce(g.status, 'scheduled')) not in ('cancelled', 'canceled', 'annulé', 'annulee', 'annulée')
      and (g.session_date + g.start_time) < v_end
      and (g.session_date + g.end_time) > v_start
  ) then
    raise exception 'Un cours collectif de ce coach occupe déjà ce créneau.';
  end if;

  if exists (
    select 1
    from public.booking_requests b
    where b.coach_id is distinct from new.coach_id
      and b.session_date = new.session_date
      and b.court_number = new.court_number
      and b.status in ('pending', 'accepted')
      and (b.session_date + b.start_time) < v_end
      and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
  ) then
    raise exception 'Ce terrain est déjà réservé par un autre coach.';
  end if;

  if exists (
    select 1
    from public.shared_court_occupancy o
    where o.coach_id is distinct from new.coach_id
      and o.session_date = new.session_date
      and lower(coalesce(o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'annulé', 'annulee', 'annulée')
      and o.court_number = new.court_number
      and (o.session_date + o.start_time) < v_end
      and (o.session_date + o.end_time) > v_start
  ) then
    raise exception 'Ce terrain est occupé par une activité de l’autre coach.';
  end if;

  if to_regprocedure(
    'private.max_club_court_occupancy(timestamp without time zone,timestamp without time zone,text,uuid,smallint,uuid,uuid)'
  ) is not null then
    if tg_op = 'UPDATE' then
      v_exclude_kind := 'booking';
      v_exclude_id := new.id;
    end if;
    execute
      'select private.max_club_court_occupancy($1,$2,$3,$4,$5,$6,$7)'
      into v_max
      using v_start, v_end, v_exclude_kind, v_exclude_id, 1::smallint, null::uuid, new.coach_id;
    if v_max is null or v_max > 4 then
      raise exception 'Aucun terrain disponible : la capacité totale du club est atteinte ou inconnue.';
    end if;
  else
    if exists (
      select 1
      from public.shared_court_occupancy o
      where o.coach_id is distinct from new.coach_id
        and o.session_date = new.session_date
        and lower(coalesce(o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'annulé', 'annulee', 'annulée')
        and o.court_number is null
        and (o.session_date + o.start_time) < v_end
        and (o.session_date + o.end_time) > v_start
    ) then
      raise exception 'Capacité des terrains inconnue sur ce créneau : réservation bloquée par sécurité.';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_coach_booking_overlap() from public, anon, authenticated;
grant execute on function private.guard_coach_booking_overlap() to service_role;

drop trigger if exists booking_requests_coach_overlap_guard on public.booking_requests;
create trigger booking_requests_coach_overlap_guard
before insert or update of coach_id, session_date, start_time, duration_minutes, court_number, status
on public.booking_requests
for each row execute function private.guard_coach_booking_overlap();

comment on function private.guard_coach_booking_overlap() is
  'Serializes club court booking writes and blocks a coach from overlapping private, individual, or group sessions across courts.';
