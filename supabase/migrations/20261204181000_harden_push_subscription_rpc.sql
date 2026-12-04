create or replace function private.register_push_subscription(
  p_endpoint text,
  p_subscription jsonb,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_user_agent text := left(coalesce(p_user_agent, ''), 1000);
  v_label text;
  v_platform text;
begin
  if v_user_id is null then
    raise exception 'Session utilisateur absente. Reconnecte-toi à Coach In.' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://'
     or p_subscription is null
     or p_subscription->>'endpoint' is distinct from p_endpoint
     or coalesce(p_subscription->'keys'->>'p256dh','') = ''
     or coalesce(p_subscription->'keys'->>'auth','') = '' then
    raise exception 'Abonnement push incomplet ou invalide.' using errcode = '22023';
  end if;
  v_label := case
    when v_user_agent ilike '%iphone%' then 'iPhone'
    when v_user_agent ilike '%ipad%' then 'iPad'
    when v_user_agent ilike '%android%' then 'Android'
    when v_user_agent ilike '%macintosh%' then 'Mac'
    when v_user_agent ilike '%windows%' then 'Windows'
    else 'Appareil'
  end;
  v_platform := case
    when v_user_agent ilike '%iphone%' or v_user_agent ilike '%ipad%' or v_user_agent ilike '%ipod%' then 'iOS'
    when v_user_agent ilike '%android%' then 'Android'
    when v_user_agent ilike '%macintosh%' then 'macOS'
    when v_user_agent ilike '%windows%' then 'Windows'
    else 'Autre'
  end;
  insert into public.push_subscriptions (
    user_id, endpoint, subscription, user_agent,
    device_label, device_platform, consented_at, last_seen_at, updated_at
  ) values (
    v_user_id, p_endpoint, p_subscription, nullif(v_user_agent, ''),
    v_label, v_platform, pg_catalog.now(), pg_catalog.now(), pg_catalog.now()
  )
  on conflict (endpoint) do update set
    subscription = excluded.subscription,
    user_agent = excluded.user_agent,
    device_label = excluded.device_label,
    device_platform = excluded.device_platform,
    consented_at = coalesce(public.push_subscriptions.consented_at, excluded.consented_at),
    last_seen_at = excluded.last_seen_at,
    updated_at = pg_catalog.now()
  where public.push_subscriptions.user_id = v_user_id;
  if not found then
    raise exception 'Cet appareil est déjà associé à un autre compte Coach In.' using errcode = '23505';
  end if;
end;
$$;
notify pgrst, 'reload schema';
