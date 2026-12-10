-- Coach B / Margaux: end Saturday private-booking availability at 13:30.
-- Group sessions remain separately scheduled and blocked; this only narrows the private window.
DO $$
DECLARE
  v_coach_id uuid;
  v_coach_count integer;
  v_updated integer;
BEGIN
  SELECT count(*), min(id)
    INTO v_coach_count, v_coach_id
  FROM public.profiles
  WHERE role = 'coach'
    AND archived_at IS NULL
    AND lower(btrim(first_name)) = 'margaux';

  IF v_coach_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one active Margaux coach profile; found %.', v_coach_count;
  END IF;

  UPDATE public.coach_weekly_availability
  SET end_time = time '13:30', updated_at = now()
  WHERE coach_id = v_coach_id
    AND weekday = 6
    AND start_time = time '12:00'
    AND end_time = time '20:00';

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 AND NOT EXISTS (
    SELECT 1
    FROM public.coach_weekly_availability
    WHERE coach_id = v_coach_id
      AND weekday = 6
      AND start_time = time '12:00'
      AND end_time = time '13:30'
      AND active = true
  ) THEN
    RAISE EXCEPTION 'Margaux Saturday private availability row was not found in the expected state.';
  END IF;
END;
$$;
