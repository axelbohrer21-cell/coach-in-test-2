create or replace function public.register_push_subscription(
  p_endpoint text,
  p_subscription jsonb,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_endpoint is null or length(trim(p_endpoint)) < 20
     or p_subscription is null
     or p_subscription->>'endpoint' is distinct from p_endpoint
     or coalesce(p_subscription->'keys'->>'p256dh','') = ''
     or coalesce(p_subscription->'keys'->>'auth','') = '' then
    raise exception 'Invalid push subscription' using errcode = '22023';
  end if;

  insert into public.push_subscriptions
    (user_id, endpoint, subscription, user_agent, created_at, updated_at, device_label, device_platform, consented_at, last_seen_at)
  values
    (v_user_id, p_endpoint, p_subscription, p_user_agent, now(), now(),
     case
       when lower(coalesce(p_user_agent,'')) like '%iphone%' then 'iPhone'
       when lower(coalesce(p_user_agent,'')) like '%ipad%' then 'iPad'
       when lower(coalesce(p_user_agent,'')) like '%android%' then 'Android'
       when lower(coalesce(p_user_agent,'')) like '%macintosh%' then 'Mac'
       when lower(coalesce(p_user_agent,'')) like '%windows%' then 'Windows'
       else 'Appareil'
     end,
     case
       when lower(coalesce(p_user_agent,'')) like '%iphone%' or lower(coalesce(p_user_agent,'')) like '%ipad%' then 'iOS'
       when lower(coalesce(p_user_agent,'')) like '%android%' then 'Android'
       when lower(coalesce(p_user_agent,'')) like '%macintosh%' then 'macOS'
       when lower(coalesce(p_user_agent,'')) like '%windows%' then 'Windows'
       else 'Autre'
     end,
     now(), now())
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    subscription = excluded.subscription,
    user_agent = excluded.user_agent,
    updated_at = now(),
    device_label = excluded.device_label,
    device_platform = excluded.device_platform,
    consented_at = coalesce(public.push_subscriptions.consented_at, now()),
    last_seen_at = now()
  returning id into v_id;

  return jsonb_build_object('registered', true, 'subscription_id', v_id);
end;
$$;

revoke all on function public.register_push_subscription(text,jsonb,text) from public, anon;
grant execute on function public.register_push_subscription(text,jsonb,text) to authenticated;
select pg_notify('pgrst','reload schema');
