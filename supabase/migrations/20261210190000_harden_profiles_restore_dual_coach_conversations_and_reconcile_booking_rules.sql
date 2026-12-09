-- Coach In: harden profile updates, restore original dual-coach conversations,
-- remove the May 8 private-booking exception, clean Axel's Monday shared marker,
-- and enforce one court per private booking request.

REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (
  first_name, last_name, email, birth_date, fft_ranking,
  age_category, player_type, avatar_url, player_color
) ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.is_private_lesson_date_allowed(p_date date)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT extract(isodow FROM p_date)::integer <> 7
    AND NOT public.is_zone_b_school_holiday(p_date)
    AND p_date NOT IN (
      date '2026-11-01', date '2026-11-11', date '2026-12-25',
      date '2027-01-01', date '2027-03-29', date '2027-05-01',
      date '2027-05-06', date '2027-05-08', date '2027-05-17'
    );
$function$;

UPDATE public.group_course_series s
SET shared_activity_id = NULL
FROM public.profiles p
WHERE p.id = s.coach_id
  AND lower(btrim(p.first_name)) = 'axel'
  AND s.active = true
  AND s.weekday = 1
  AND s.start_time = time '18:30'
  AND s.end_time = time '19:30'
  AND s.shared_activity_id IS NOT NULL;

UPDATE public.group_sessions g
SET shared_activity_id = NULL
FROM public.profiles p
WHERE p.id = g.coach_id
  AND lower(btrim(p.first_name)) = 'axel'
  AND g.session_date >= (now() AT TIME ZONE 'Europe/Paris')::date
  AND g.start_time = time '18:30'
  AND g.end_time = time '19:30'
  AND g.status = 'scheduled'
  AND g.shared_activity_id IS NOT NULL;

DO $block$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_constraintdef(oid)
    INTO v_def
  FROM pg_constraint
  WHERE conrelid = 'public.booking_requests'::regclass
    AND conname = 'booking_requests_court_count_check';

  IF v_def IS NOT NULL AND v_def <> 'CHECK ((court_count = 1))' THEN
    ALTER TABLE public.booking_requests
      DROP CONSTRAINT booking_requests_court_count_check;
    ALTER TABLE public.booking_requests
      ADD CONSTRAINT booking_requests_court_count_check CHECK (court_count = 1);
  ELSIF v_def IS NULL THEN
    ALTER TABLE public.booking_requests
      ADD CONSTRAINT booking_requests_court_count_check CHECK (court_count = 1);
  END IF;
END;
$block$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role text := 'player';
  v_invite public.coach_referral_invites%rowtype;
  v_token text := nullif(new.raw_user_meta_data ->> 'coach_invite_token', '');
  v_primary_coach_key text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'primary_coach', '')));
  v_primary_coach_id uuid := null;
  v_primary_coach_count integer := 0;
BEGIN
  IF lower(coalesce(new.email,'')) = 'axel.bohrer21@gmail.com' THEN
    v_role := 'admin';
  ELSIF v_token IS NOT NULL THEN
    SELECT i.* INTO v_invite
    FROM public.coach_referral_invites i
    JOIN public.profiles sponsor ON sponsor.id=i.sponsor_coach_id
    WHERE i.token::text=v_token AND i.used_at IS NULL AND i.expires_at>now()
      AND sponsor.role='coach' AND sponsor.archived_at IS NULL
    FOR UPDATE OF i;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lien de parrainage coach invalide, expiré ou déjà utilisé.'; END IF;
    v_role := 'coach';
  END IF;

  IF v_role = 'player' AND v_primary_coach_key <> '' THEN
    IF v_primary_coach_key NOT IN ('axel','margaux') THEN
      RAISE EXCEPTION 'Coach principal invalide. Choisis Axel ou Margaux.';
    END IF;
    SELECT count(*) INTO v_primary_coach_count
    FROM public.profiles c
    WHERE c.role='coach' AND c.archived_at IS NULL
      AND lower(btrim(coalesce(c.first_name,'')))=v_primary_coach_key;
    IF v_primary_coach_count <> 1 THEN
      RAISE EXCEPTION 'Le coach choisi est introuvable ou son compte est ambigu.';
    END IF;
    SELECT c.id INTO v_primary_coach_id
    FROM public.profiles c
    WHERE c.role='coach' AND c.archived_at IS NULL
      AND lower(btrim(coalesce(c.first_name,'')))=v_primary_coach_key;
  END IF;

  INSERT INTO public.profiles(id,email,first_name,last_name,role,primary_coach_id)
  VALUES(
    new.id,
    coalesce(new.email,''),
    coalesce(new.raw_user_meta_data ->> 'first_name',''),
    coalesce(new.raw_user_meta_data ->> 'last_name',''),
    v_role,
    v_primary_coach_id
  )
  ON CONFLICT(id) DO UPDATE SET
    email=excluded.email,
    role=case when lower(coalesce(new.email,''))='axel.bohrer21@gmail.com' then 'admin' else public.profiles.role end,
    primary_coach_id=coalesce(public.profiles.primary_coach_id,excluded.primary_coach_id);

  IF v_primary_coach_id IS NOT NULL AND v_role='player' THEN
    INSERT INTO public.coach_players(coach_id,player_id)
    SELECT c.id,new.id
    FROM public.profiles c
    WHERE c.role='coach' AND c.archived_at IS NULL
      AND lower(btrim(coalesce(c.first_name,''))) IN ('axel','margaux')
    ON CONFLICT(coach_id,player_id) DO NOTHING;

    INSERT INTO public.coach_player_conversations(coach_id,player_id)
    SELECT c.id,new.id
    FROM public.profiles c
    WHERE c.role='coach' AND c.archived_at IS NULL
      AND lower(btrim(coalesce(c.first_name,''))) IN ('axel','margaux')
    ON CONFLICT(coach_id,player_id) DO NOTHING;
  END IF;

  IF v_token IS NOT NULL AND v_role='coach' THEN
    UPDATE public.coach_referral_invites SET used_at=now(), referred_coach_id=new.id WHERE id=v_invite.id;
    INSERT INTO public.coach_referrals(referred_coach_id,sponsor_coach_id,invite_id)
    VALUES(new.id,v_invite.sponsor_coach_id,v_invite.id);
  END IF;
  RETURN new;
END;
$function$;
