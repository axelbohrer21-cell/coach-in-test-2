-- Reconcile booking conflict predicates without changing booking data.
-- Cancelled historical training/group rows must not occupy a coach's future slot.
-- Use the shared Zone B/public-holiday helper in both TEST and PRODUCTION.

do $migration$
declare
  v_patch record;
  v_oid oid;
  v_definition text;
begin
  for v_patch in
    select * from (values
      (
        'request_private_booking',
        $old$where s.created_by = p_coach_id
      and s.session_date = p_session_date$old$,
        $new$where s.created_by = p_coach_id
      and s.session_date = p_session_date
      and lower(coalesce(s.status, '')) not in ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')$new$
      ),
      (
        'request_private_booking',
        $old$and g.status <> 'cancelled'$old$,
        $new$and lower(coalesce(g.status, 'scheduled')) not in ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')$new$
      ),
      (
        'request_private_booking',
        $old$and o.status not in ('cancelled', 'canceled', 'rejected', 'annulé', 'annulee')$old$,
        $new$and lower(coalesce(o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'annulé', 'annule', 'annulée', 'annulee')$new$
      ),
      (
        'review_private_booking',
        $old$where s.created_by = v_booking.coach_id
        and s.session_date = v_booking.session_date$old$,
        $new$where s.created_by = v_booking.coach_id
        and s.session_date = v_booking.session_date
        and lower(coalesce(s.status, '')) not in ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')$new$
      ),
      (
        'review_private_booking',
        $old$and g.status <> 'cancelled'$old$,
        $new$and lower(coalesce(g.status, 'scheduled')) not in ('cancelled', 'canceled', 'annulé', 'annule', 'annulée', 'annulee')$new$
      ),
      (
        'review_private_booking',
        $old$and o.status not in ('cancelled', 'canceled', 'rejected', 'annulé', 'annulee')$old$,
        $new$and lower(coalesce(o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'annulé', 'annule', 'annulée', 'annulee')$new$
      )
    ) as patches(function_name, old_text, new_text)
  loop
    if v_patch.function_name = 'request_private_booking' then
      v_oid := 'private.request_private_booking(uuid,date,time without time zone,integer,smallint)'::regprocedure;
    else
      v_oid := 'private.review_private_booking(uuid,text,text)'::regprocedure;
    end if;

    v_definition := pg_get_functiondef(v_oid);

    if position(v_patch.new_text in v_definition) = 0 then
      if position(v_patch.old_text in v_definition) = 0 then
        raise exception 'Expected booking predicate not found in private.%', v_patch.function_name;
      end if;
      v_definition := replace(v_definition, v_patch.old_text, v_patch.new_text);
      execute v_definition;
    end if;
  end loop;
end;
$migration$;

create or replace function private.assert_private_booking_date_available()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_start_local timestamp;
  v_end_local timestamp;
  v_start_tz timestamptz;
  v_end_tz timestamptz;
begin
  if new.status not in ('pending','accepted') then
    return new;
  end if;

  if new.session_date is null or new.start_time is null
     or new.duration_minutes not in (60,90,120) or new.coach_id is null then
    raise exception 'Informations de réservation invalides.';
  end if;

  if not public.is_private_lesson_date_allowed(new.session_date) then
    raise exception 'Les cours particuliers ne sont pas autorisés pendant les vacances scolaires, les dimanches ou les jours fériés (sauf le 8 mai).';
  end if;

  v_start_local := new.session_date + new.start_time;
  v_end_local := v_start_local + make_interval(mins => new.duration_minutes);
  v_start_tz := v_start_local at time zone 'Europe/Paris';
  v_end_tz := v_end_local at time zone 'Europe/Paris';

  if exists (
    select 1
    from public.coach_unavailability u
    where u.coach_id = new.coach_id
      and u.starts_at is not null
      and u.ends_at is not null
      and u.ends_at > u.starts_at
      and u.starts_at < v_end_tz
      and u.ends_at > v_start_tz
  ) then
    raise exception 'Le coach est indisponible sur ce créneau.';
  end if;

  return new;
end;
$function$;

comment on function private.assert_private_booking_date_available() is
  'Canonical private booking date guard using the shared Zone B, Sunday and public-holiday helper, plus Europe/Paris coach unavailability.';
