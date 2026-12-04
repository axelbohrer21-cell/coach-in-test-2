-- Restore the public PostgREST wrapper around the existing owner-checked private registration routine.
create or replace function public.register_push_subscription(
  p_endpoint text,
  p_subscription jsonb,
  p_user_agent text default null
)
returns void
language sql
set search_path = ''
as $$
  select private.register_push_subscription(p_endpoint, p_subscription, p_user_agent);
$$;

revoke all on function public.register_push_subscription(text,jsonb,text) from public, anon;
grant execute on function public.register_push_subscription(text,jsonb,text) to authenticated, service_role;
select pg_notify('pgrst','reload schema');
