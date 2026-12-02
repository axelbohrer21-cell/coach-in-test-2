-- Secure the push delivery webhook and make its endpoint project-specific.
-- Provision these three secrets separately in Supabase Vault in each environment:
-- coach_in_supabase_url, coach_in_anon_key, coach_in_push_secret.

create or replace function public.verify_push_webhook_secret(p_candidate text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Forbidden';
  end if;

  return exists (
    select 1
    from vault.decrypted_secrets s
    where s.name = 'coach_in_push_secret'
      and s.decrypted_secret = p_candidate
  );
end;
$function$;

revoke all on function public.verify_push_webhook_secret(text) from public, anon, authenticated;
grant execute on function public.verify_push_webhook_secret(text) to service_role;

comment on function public.verify_push_webhook_secret(text) is
  'Internal-only check used by the send-web-push Edge Function; requires service_role and a Vault secret.';

create or replace function public.enqueue_coach_in_push()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_supabase_url text;
  v_anon_key text;
  v_internal_secret text;
begin
  insert into public.push_delivery_log(notification_id, notification_table, status)
  values (new.id, tg_table_name, 'queued')
  on conflict (notification_id) do nothing;

  select
    max(case when s.name = 'coach_in_supabase_url' then s.decrypted_secret end),
    max(case when s.name = 'coach_in_anon_key' then s.decrypted_secret end),
    max(case when s.name = 'coach_in_push_secret' then s.decrypted_secret end)
  into v_supabase_url, v_anon_key, v_internal_secret
  from vault.decrypted_secrets s
  where s.name in ('coach_in_supabase_url', 'coach_in_anon_key', 'coach_in_push_secret');

  if coalesce(v_supabase_url, '') = ''
     or coalesce(v_anon_key, '') = ''
     or coalesce(v_internal_secret, '') = '' then
    raise warning 'Coach In push webhook secrets are not provisioned; delivery remains queued.';
    return new;
  end if;

  perform net.http_post(
    url := rtrim(v_supabase_url, '/') || '/functions/v1/send-web-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_anon_key,
      'x-coach-in-internal-secret', v_internal_secret
    ),
    body := jsonb_build_object('table', tg_table_name, 'notificationId', new.id)
  );

  return new;
end;
$function$;

revoke all on function public.enqueue_coach_in_push() from public, anon, authenticated;
grant execute on function public.enqueue_coach_in_push() to service_role;
comment on function public.enqueue_coach_in_push() is
  'Queues push delivery from persisted notifications; sends only notification ID and authenticates the internal webhook with Supabase Vault.';
