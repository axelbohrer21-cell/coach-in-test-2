-- Keep public role helper RPCs as invoker wrappers. The private helpers
-- retain the narrowly scoped SECURITY DEFINER lookup required by RLS.
CREATE OR REPLACE FUNCTION public.is_coach()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.is_coach();
$function$;

CREATE OR REPLACE FUNCTION public.is_player()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.is_player();
$function$;

REVOKE ALL ON FUNCTION public.is_coach() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_player() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_coach() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_player() TO authenticated;
