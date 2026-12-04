-- Keep the authenticated PostgREST RPC endpoint explicit and refresh its schema cache.
create or replace function public.register_push_subscription(
  p_endpoint text,
  p_subscription jsonb,
  p_user_agent text default null
)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.register_push_subscription(p_endpoint, p_subscription, p_user_agent);
$function$;

revoke all on function public.register_push_subscription(text,jsonb,text) from public, anon;
grant execute on function public.register_push_subscription(text,jsonb,text) to authenticated, service_role;

notify pgrst, 'reload schema';
