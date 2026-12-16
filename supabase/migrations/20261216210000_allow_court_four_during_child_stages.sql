-- Court 4 remains bookable during Zone B child stages when genuinely free.
-- Stage rows occupy courts 1-3; the slot guard already rejects those courts.
begin;
CREATE OR REPLACE FUNCTION private.request_private_booking(p_coach_id uuid, p_session_date date, p_start_time time without time zone, p_duration_minutes integer, p_court_number smallint DEFAULT NULL::smallint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_player uuid := auth.uid();
  v_id uuid;
  v_start timestamp;
  v_end timestamp;
  v_max integer;
begin
  if v_player is null or not public.is_player() then
    raise exception 'Connexion joueur requise.';
  end if;

  if p_coach_id is null or p_session_date is null or p_start_time is null
     or p_duration_minutes is null or p_court_number is null then
    raise exception 'Informations de réservation incomplètes.';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_coach_id and role = 'coach' and archived_at is null
  ) then
    raise exception 'Coach invalide.';
  end if;

  if not exists (
    select 1 from public.coach_players cp
    where cp.coach_id = p_coach_id and cp.player_id = v_player
  ) then
    raise exception 'Tu dois être lié à ce coach pour réserver un cours.';
  end if;

  if p_duration_minutes not in (60, 90, 120) then
    raise exception 'Durée non autorisée.';
  end if;

  if p_court_number not between 1 and 4 then
    raise exception 'Court invalide.';
  end if;

  if extract(minute from p_start_time)::integer % 30 <> 0
     or extract(second from p_start_time)::integer <> 0 then
    raise exception 'Le départ doit être à l’heure pile ou à la demi-heure.';
  end if;

  if not public.is_private_lesson_date_allowed(p_session_date) then
    raise exception 'Les cours particuliers ne sont pas disponibles le dimanche ou les jours fériés (sauf le 8 mai).';
  end if;

  v_start := p_session_date + p_start_time;
  v_end := v_start + make_interval(mins => p_duration_minutes);

  if (v_start at time zone 'Europe/Paris') < now() + interval '30 minutes' then
    raise exception 'La réservation doit être effectuée au moins 30 minutes avant le début du cours.';
  end if;

  if not exists (
    select 1
    from public.coach_weekly_availability a
    where a.coach_id = p_coach_id
      and a.weekday = extract(isodow from p_session_date)::smallint
      and a.active = true
      and a.start_time <= p_start_time
      and a.end_time >= (p_start_time + make_interval(mins => p_duration_minutes))
      and (a.court_number is null or a.court_number = p_court_number)
  ) then
    raise exception 'Ce créneau ne fait pas partie des disponibilités publiées par le coach.';
  end if;

  -- Serialize all court decisions for this club and date.
  perform pg_advisory_xact_lock(hashtextextended('club-courts:' || p_session_date::text, 0));

  -- A player cannot hold overlapping requests with either coach.
  if exists (
    select 1 from public.booking_requests b
    where b.player_id = v_player
      and b.session_date = p_session_date
      and b.status in ('pending', 'accepted')
      and (b.session_date + b.start_time) < v_end
      and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
  ) then
    raise exception 'Tu as déjà une demande ou un cours qui chevauche ce créneau.';
  end if;

  -- A previously scheduled lesson for this player also occupies their time.
  if exists (
    select 1 from public.training_sessions s
    where s.player_id = v_player
      and s.session_date = p_session_date
      and lower(coalesce(s.status, '')) not in
        ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee',
         'completed', 'done', 'terminé', 'termine')
      and (s.session_date + coalesce(s.session_time, time '00:00')) < v_end
      and (s.session_date + coalesce(s.session_time, time '00:00')
           + make_interval(mins => coalesce(s.duration_minutes, 60))) > v_start
  ) then
    raise exception 'Tu as déjà une séance planifiée sur ce créneau.';
  end if;

  if exists (
    select 1 from public.booking_requests b
    where b.coach_id = p_coach_id
      and b.session_date = p_session_date
      and b.status in ('pending', 'accepted')
      and (b.session_date + b.start_time) < v_end
      and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
  ) then
    raise exception 'Ce créneau est déjà demandé ou réservé.';
  end if;

  if exists (
    select 1 from public.training_sessions s
    where s.created_by = p_coach_id
      and s.session_date = p_session_date
      and lower(coalesce(s.status, '')) not in
        ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')
      and (s.session_date + coalesce(s.session_time, time '00:00')) < v_end
      and (s.session_date + coalesce(s.session_time, time '00:00')
           + make_interval(mins => coalesce(s.duration_minutes, 60))) > v_start
  ) then
    raise exception 'Le coach a déjà une séance sur ce créneau.';
  end if;

  if exists (
    select 1 from public.group_sessions g
    where g.coach_id = p_coach_id
      and g.session_date = p_session_date
      and lower(coalesce(g.status, 'scheduled')) not in
        ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')
      and (g.session_date + g.start_time) < v_end
      and (g.session_date + g.end_time) > v_start
      and not (
        p_court_number = 4
        and g.audience = 'enfants'
        and g.theme = 'Stage enfants'
        and g.start_time = time '09:30'
        and g.end_time = time '16:30'
        and public.is_zone_b_school_holiday(g.session_date)
      )
  ) then
    raise exception 'Le coach est indisponible : un cours collectif est prévu sur ce créneau.';
  end if;

  if exists (
    select 1 from public.shared_court_occupancy o
    where o.coach_id is distinct from p_coach_id
      and o.session_date = p_session_date
      and lower(coalesce(o.status, '')) not in
        ('cancelled', 'canceled', 'rejected', 'annulé', 'annule', 'annulée', 'annulee')
      and o.court_number = p_court_number
      and (o.session_date + o.start_time) < v_end
      and (o.session_date + o.end_time) > v_start
  ) then
    raise exception 'Conflit de terrain : un autre coach occupe déjà ce créneau.';
  end if;

  v_max := private.max_club_court_occupancy(
    v_start, v_end, null::text, null::uuid, 1::smallint, null::uuid, p_coach_id
  );
  if v_max > 4 then
    raise exception 'Aucun terrain disponible : les quatre terrains sont déjà occupés sur ce créneau.';
  end if;

  insert into public.booking_requests (
    coach_id, player_id, session_date, start_time, duration_minutes, court_number, status
  )
  values (
    p_coach_id, v_player, p_session_date, p_start_time, p_duration_minutes, p_court_number, 'pending'
  )
  returning id into v_id;

  insert into public.coach_notifications (
    coach_id, player_id, notification_type, title, body, target_path
  )
  values (
    p_coach_id, v_player, 'booking_request',
    'Nouvelle demande de cours',
    'Une demande de cours particulier attend ta réponse.',
    'bookings'
  );

  return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION private.review_private_booking(p_request_id uuid, p_decision text, p_coach_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_booking public.booking_requests%rowtype;
  v_first_name text;
  v_when text;
  v_enabled boolean := true;
  v_start timestamp;
  v_end timestamp;
  v_max integer;
begin
  if auth.uid() is null or not public.is_coach() then
    raise exception 'Connexion coach requise.';
  end if;
  if p_decision not in ('accepted', 'rejected') then
    raise exception 'Décision invalide.';
  end if;

  select * into v_booking
  from public.booking_requests
  where id = p_request_id
  for update;

  if not found or v_booking.coach_id <> auth.uid() then
    raise exception 'Demande introuvable.';
  end if;
  if v_booking.status <> 'pending' then
    raise exception 'Cette demande a déjà été traitée.';
  end if;

  if p_decision = 'accepted' then
    if v_booking.duration_minutes not in (60, 90, 120)
       or v_booking.court_number is null
       or v_booking.court_number not between 1 and 4 then
      raise exception 'Les informations de cette réservation ne sont plus valides.';
    end if;

    if extract(minute from v_booking.start_time)::integer % 30 <> 0
       or extract(second from v_booking.start_time)::integer <> 0 then
      raise exception 'Le départ doit être à l’heure pile ou à la demi-heure.';
    end if;

    if not public.is_private_lesson_date_allowed(v_booking.session_date) then
      raise exception 'Les cours particuliers ne sont pas disponibles le dimanche ou les jours fériés (sauf le 8 mai).';
    end if;

    v_start := v_booking.session_date + v_booking.start_time;
    v_end := v_start + make_interval(mins => v_booking.duration_minutes);

    if (v_start at time zone 'Europe/Paris') < now() + interval '30 minutes' then
      raise exception 'Impossible de confirmer un cours à moins de 30 minutes de son début.';
    end if;

    if not exists (
      select 1 from public.coach_players cp
      where cp.coach_id = v_booking.coach_id
        and cp.player_id = v_booking.player_id
    ) then
      raise exception 'Impossible de confirmer : le joueur n’est plus lié à ce coach.';
    end if;

    if not exists (
      select 1 from public.coach_weekly_availability a
      where a.coach_id = v_booking.coach_id
        and a.weekday = extract(isodow from v_booking.session_date)::smallint
        and a.active = true
        and a.start_time <= v_booking.start_time
        and a.end_time >= (v_booking.start_time + make_interval(mins => v_booking.duration_minutes))
        and (a.court_number is null or a.court_number = v_booking.court_number)
    ) then
      raise exception 'Impossible de confirmer : ce créneau ne fait plus partie des disponibilités du coach.';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('club-courts:' || v_booking.session_date::text, 0));

    if exists (
      select 1 from public.booking_requests b
      where b.id <> v_booking.id
        and b.player_id = v_booking.player_id
        and b.session_date = v_booking.session_date
        and b.status in ('pending', 'accepted')
        and (b.session_date + b.start_time) < v_end
        and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
    ) then
      raise exception 'Impossible de confirmer : le joueur a une autre demande ou un cours qui chevauche ce créneau.';
    end if;

    if exists (
      select 1 from public.training_sessions s
      where s.player_id = v_booking.player_id
        and s.session_date = v_booking.session_date
        and lower(coalesce(s.status, '')) not in
          ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee',
           'completed', 'done', 'terminé', 'termine')
        and (s.session_date + coalesce(s.session_time, time '00:00')) < v_end
        and (s.session_date + coalesce(s.session_time, time '00:00')
             + make_interval(mins => coalesce(s.duration_minutes, 60))) > v_start
    ) then
      raise exception 'Impossible de confirmer : le joueur a déjà une séance planifiée sur ce créneau.';
    end if;

    if exists (
      select 1 from public.booking_requests b
      where b.id <> v_booking.id
        and b.coach_id = v_booking.coach_id
        and b.session_date = v_booking.session_date
        and b.status in ('pending', 'accepted')
        and (b.session_date + b.start_time) < v_end
        and (b.session_date + b.start_time + make_interval(mins => b.duration_minutes)) > v_start
    ) then
      raise exception 'Conflit : le créneau a été réservé entre-temps.';
    end if;

    if exists (
      select 1 from public.training_sessions s
      where s.created_by = v_booking.coach_id
        and s.session_date = v_booking.session_date
        and lower(coalesce(s.status, '')) not in
          ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')
        and (s.session_date + coalesce(s.session_time, time '00:00')) < v_end
        and (s.session_date + coalesce(s.session_time, time '00:00')
             + make_interval(mins => coalesce(s.duration_minutes, 60))) > v_start
    ) then
      raise exception 'Conflit : le coach a ajouté une séance sur ce créneau.';
    end if;

    if exists (
      select 1 from public.group_sessions g
      where g.coach_id = v_booking.coach_id
        and g.session_date = v_booking.session_date
        and lower(coalesce(g.status, 'scheduled')) not in
          ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')
        and (g.session_date + g.start_time) < v_end
        and (g.session_date + g.end_time) > v_start
      and not (
        v_booking.court_number = 4
        and g.audience = 'enfants'
        and g.theme = 'Stage enfants'
        and g.start_time = time '09:30'
        and g.end_time = time '16:30'
        and public.is_zone_b_school_holiday(g.session_date)
      )
    ) then
      raise exception 'Conflit : un cours collectif occupe ce créneau.';
    end if;

    if exists (
      select 1 from public.shared_court_occupancy o
      where o.coach_id is distinct from v_booking.coach_id
        and o.session_date = v_booking.session_date
        and lower(coalesce(o.status, '')) not in
          ('cancelled', 'canceled', 'rejected', 'annulé', 'annule', 'annulée', 'annulee')
        and o.court_number = v_booking.court_number
        and (o.session_date + o.start_time) < v_end
        and (o.session_date + o.end_time) > v_start
    ) then
      raise exception 'Conflit de terrain : un autre coach occupe déjà ce créneau.';
    end if;

    v_max := private.max_club_court_occupancy(
      v_start, v_end, 'booking', v_booking.id, 1::smallint, null::uuid, v_booking.coach_id
    );
    if v_max > 4 then
      raise exception 'Impossible de confirmer : les quatre terrains sont déjà occupés sur ce créneau.';
    end if;
  end if;

  update public.booking_requests
  set status = p_decision, coach_note = coalesce(p_coach_note, ''), reviewed_at = now()
  where id = p_request_id;

  select coalesce(nullif(trim(first_name), ''), '')
  into v_first_name
  from public.profiles
  where id = v_booking.player_id;

  v_when := pg_catalog.to_char(v_booking.session_date, 'DD/MM/YYYY')
    || ' à ' || pg_catalog.to_char(v_booking.start_time, 'HH24:MI');

  select coalesce(booking_decisions, true)
  into v_enabled
  from public.notification_preferences
  where user_id = v_booking.player_id;
  if not found then v_enabled := true; end if;

  if v_enabled then
    insert into public.player_notifications (
      player_id, coach_id, notification_type, title, body, target_path, source_id
    )
    values (
      v_booking.player_id, v_booking.coach_id, 'booking_decision',
      case when p_decision = 'accepted'
        then case when v_first_name <> '' then v_first_name || ', ton cours est confirmé !' else 'Ton cours est confirmé !' end
        else case when v_first_name <> '' then v_first_name || ', ta demande de cours a été refusée' else 'Demande de cours refusée' end
      end,
      case when p_decision = 'accepted'
        then 'Ton cours particulier est confirmé pour le ' || v_when
          || ' · durée : ' || v_booking.duration_minutes || ' min · court ' || v_booking.court_number || '.'
        else 'Ta demande de cours particulier du ' || v_when || ' n’a pas été acceptée.'
      end,
      'bookings', v_booking.id
    );
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION private.guard_coach_booking_overlap()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      and not (
        new.court_number = 4
        and g.audience = 'enfants'
        and g.theme = 'Stage enfants'
        and g.start_time = time '09:30'
        and g.end_time = time '16:30'
        and public.is_zone_b_school_holiday(g.session_date)
      )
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
CREATE OR REPLACE FUNCTION public.guard_coach_in_schedule_dates()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
      raise exception 'Les cours particuliers sont suspendus le dimanche et les jours fériés (sauf le 8 mai).';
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

commit;
