-- Align database holiday functions with the official Zone B return dates and 2027 Easter Monday.
-- Source of truth: the already validated TEST definitions.

CREATE OR REPLACE FUNCTION public.is_zone_b_school_holiday(p_date date)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from (values
      (date '2026-10-17', date '2026-11-01'),
      (date '2026-12-19', date '2027-01-03'),
      (date '2027-02-20', date '2027-03-07'),
      (date '2027-04-17', date '2027-05-02')
    ) as holidays(starts_on, ends_on)
    where p_date between starts_on and ends_on
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_private_lesson_date_allowed(p_date date)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select extract(isodow from p_date)::integer <> 7
    and not public.is_zone_b_school_holiday(p_date)
    and (
      p_date = date '2027-05-08'
      or p_date not in (
        date '2026-11-01', date '2026-11-11', date '2026-12-25',
        date '2027-01-01', date '2027-03-29', date '2027-05-01',
        date '2027-05-06', date '2027-05-17'
      )
    );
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

      v_stage := new.audience='enfants'
        and new.theme='Stage enfants'
        and public.is_zone_b_school_holiday(new.session_date)
        and v_day between 1 and 5
        and new.start_time=time '09:30'
        and new.end_time=time '16:30'
        and new.court_number between 1 and 3;

      v_coach_b_vacation_saturday :=
        new.coach_id=v_coach_b_id
        and new.audience='enfants'
        and new.session_date in (date '2026-10-17',date '2026-12-19',date '2027-02-20',date '2027-04-17')
        and v_day=6
        and new.start_time=time '09:30'
        and new.end_time=time '13:30'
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
        if v_day not in (1,2,3,4,5) then
          raise exception 'Les cours collectifs adultes sont prévus du lundi au vendredi.';
        end if;
        if new.session_date in (
          date '2026-11-01',date '2026-11-11',date '2026-12-25',date '2027-01-01',
          date '2027-03-29',date '2027-05-01',date '2027-05-06',date '2027-05-08',date '2027-05-17'
        ) then
          raise exception 'Aucun cours collectif adulte les jours fériés.';
        end if;
      elsif new.audience='enfants' then
        if v_stage then
          if new.session_date in (date '2026-12-25',date '2027-01-01') then
            raise exception 'Aucun stage les jours fériés.';
          end if;
        elsif v_vacation_saturday then
          null;
        else
          if v_day not in (3,6) then
            raise exception 'Les cours collectifs enfants sont prévus les mercredis et samedis.';
          end if;
          if public.is_zone_b_school_holiday(new.session_date) then
            raise exception 'Les cours enfants hebdomadaires sont suspendus pendant les vacances.';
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
