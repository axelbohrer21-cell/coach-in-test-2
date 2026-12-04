alter table public.push_subscriptions
  add column if not exists device_label text,
  add column if not exists device_platform text,
  add column if not exists consented_at timestamptz,
  add column if not exists last_seen_at timestamptz;

update public.push_subscriptions
set consented_at = coalesce(consented_at, created_at),
    last_seen_at = coalesce(last_seen_at, updated_at),
    device_label = coalesce(device_label,
      case
        when user_agent ilike '%iphone%' then 'iPhone'
        when user_agent ilike '%ipad%' then 'iPad'
        when user_agent ilike '%android%' then 'Android'
        when user_agent ilike '%macintosh%' then 'Mac'
        when user_agent ilike '%windows%' then 'Windows'
        else 'Appareil non identifié'
      end),
    device_platform = coalesce(device_platform,
      case
        when user_agent ilike '%iphone%' or user_agent ilike '%ipad%' then 'iOS'
        when user_agent ilike '%android%' then 'Android'
        when user_agent ilike '%macintosh%' then 'macOS'
        when user_agent ilike '%windows%' then 'Windows'
        else 'Autre'
      end);

create or replace function private.register_push_subscription(
  p_endpoint text,
  p_subscription jsonb,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_label text;
  v_platform text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_endpoint is null or length(trim(p_endpoint)) = 0
     or p_subscription is null
     or p_subscription->>'endpoint' is distinct from p_endpoint
     or coalesce(p_subscription->'keys'->>'p256dh','') = ''
     or coalesce(p_subscription->'keys'->>'auth','') = '' then
    raise exception 'Invalid push subscription' using errcode = '22023';
  end if;

  v_label := case
    when p_user_agent ilike '%iphone%' then 'iPhone'
    when p_user_agent ilike '%ipad%' then 'iPad'
    when p_user_agent ilike '%android%' then 'Android'
    when p_user_agent ilike '%macintosh%' then 'Mac'
    when p_user_agent ilike '%windows%' then 'Windows'
    else 'Appareil non identifié'
  end;

  v_platform := case
    when p_user_agent ilike '%iphone%' or p_user_agent ilike '%ipad%' then 'iOS'
    when p_user_agent ilike '%android%' then 'Android'
    when p_user_agent ilike '%macintosh%' then 'macOS'
    when p_user_agent ilike '%windows%' then 'Windows'
    else 'Autre'
  end;

  insert into public.push_subscriptions (
    user_id, endpoint, subscription, user_agent,
    device_label, device_platform, consented_at, last_seen_at, updated_at
  )
  values (
    v_user_id, p_endpoint, p_subscription, p_user_agent,
    v_label, v_platform, pg_catalog.now(), pg_catalog.now(), pg_catalog.now()
  )
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        subscription = excluded.subscription,
        user_agent = excluded.user_agent,
        device_label = excluded.device_label,
        device_platform = excluded.device_platform,
        consented_at = excluded.consented_at,
        last_seen_at = excluded.last_seen_at,
        updated_at = pg_catalog.now();
end;
$function$;

revoke all on function private.register_push_subscription(text,jsonb,text) from public, anon;
grant execute on function private.register_push_subscription(text,jsonb,text) to authenticated, service_role;
