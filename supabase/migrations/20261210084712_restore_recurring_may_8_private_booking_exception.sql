CREATE OR REPLACE FUNCTION public.is_private_lesson_date_allowed(p_date date)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT extract(isodow FROM p_date)::integer <> 7
    AND NOT public.is_zone_b_school_holiday(p_date)
    AND (
      (extract(month FROM p_date)::integer = 5 AND extract(day FROM p_date)::integer = 8)
      OR p_date NOT IN (
        date '2026-11-01', date '2026-11-11', date '2026-12-25',
        date '2027-01-01', date '2027-03-29', date '2027-05-01',
        date '2027-05-06', date '2027-05-17'
      )
    );
$function$;
