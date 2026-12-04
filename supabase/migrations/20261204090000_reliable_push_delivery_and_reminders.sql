-- Coach In: durable push delivery retries, per-device deduplication and resilient 24h reminders.

alter table public.push_delivery_log
  add column if not exists attempt_count integer not null default 0,
  add column if not exists next_attempt_at timestamptz not null default now(),
  add column if not exists last_attempt_at timestamptz;

create index if not exists push_delivery_log_retry_idx
  on public.push_delivery_log(status, next_attempt_at, updated_at);

create table if not exists public.push_delivery_receipts (
  notification_table text not null check (notification_table in ('coach_notifications','player_notifications')),
  notification_id uuid not null,
  subscription_id uuid not null,
  status text not null check (status in ('sent','failed','expired')),
  attempt_count integer not null default 0,
  last_error text,
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (notification_table, notification_id, subscription_id)
);

alter table public.push_delivery_receipts enable row level security;
revoke all on public.push_delivery_receipts from public, anon, authenticated;
grant select, insert, update, delete on public.push_delivery_receipts to service_role;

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
  insert into public.push_delivery_log(
    notification_id, notification_table, status, attempt_count,
    next_attempt_at, last_attempt_at, updated_at
  )
  values (new.id, tg_table_name, 'queued', 1, now() + interval '1 minute', now(), now())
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
    raise warning 'Coach In push webhook secrets are not provisioned; delivery remains queued for retry.';
    return new;
  end if;

  begin
    perform net.http_post(
      url := rtrim(v_supabase_url, '/') || '/functions/v1/send-web-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_anon_key,
        'x-coach-internal-secret', v_internal_secret
      ),
      body := jsonb_build_object('table', tg_table_name, 'notificationId', new.id)
    );
  exception when others then
    update public.push_delivery_log
    set status = 'failed', last_error = sqlerrm, updated_at = now()
    where notification_id = new.id and notification_table = tg_table_name;
  end;

  return new;
end;
$function$;

create or replace function public.dispatch_due_coach_in_push()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_delivery record;
  v_supabase_url text;
  v_anon_key text;
  v_internal_secret text;
  v_dispatched integer := 0;
begin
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
    return 0;
  end if;

  for v_delivery in
    select d.notification_id, d.notification_table, d.attempt_count
    from public.push_delivery_log d
    where d.attempt_count < 8
      and (
        (d.status in ('queued','failed','partial') and d.next_attempt_at <= now())
        or (d.status = 'sending' and d.updated_at <= now() - interval '3 minutes')
      )
    order by d.next_attempt_at, d.created_at
    for update skip locked
    limit 100
  loop
    update public.push_delivery_log
    set status = 'queued',
        attempt_count = attempt_count + 1,
        last_attempt_at = now(),
        next_attempt_at = now() + make_interval(mins => least(60, (power(2, least(attempt_count + 1, 6)))::integer)),
        last_error = case when status = 'sending' then 'Previous delivery attempt timed out; retrying.' else last_error end,
        updated_at = now()
    where notification_id = v_delivery.notification_id
      and notification_table = v_delivery.notification_table;

    begin
      perform net.http_post(
        url := rtrim(v_supabase_url, '/') || '/functions/v1/send-web-push',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || v_anon_key,
          'x-coach-internal-secret', v_internal_secret
        ),
        body := jsonb_build_object(
          'table', v_delivery.notification_table,
          'notificationId', v_delivery.notification_id
        )
      );
      v_dispatched := v_dispatched + 1;
    exception when others then
      update public.push_delivery_log
      set status = 'failed', last_error = sqlerrm, updated_at = now()
      where notification_id = v_delivery.notification_id
        and notification_table = v_delivery.notification_table;
    end;
  end loop;

  return v_dispatched;
end;
$function$;

revoke all on function public.dispatch_due_coach_in_push() from public, anon, authenticated;
grant execute on function public.dispatch_due_coach_in_push() to postgres, service_role;

-- A delayed cron execution must still send the 24h reminder once, rather than miss it forever.
create or replace function public.process_booking_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_booking record;
  v_sent integer := 0;
  v_player_enabled boolean;
  v_coach_enabled boolean;
  v_first_name text;
  v_when text;
begin
  for v_booking in
    select b.id,b.player_id,b.coach_id,b.session_date,b.start_time,b.duration_minutes,b.court_number
    from public.booking_requests b
    where b.status = 'accepted'
      and b.reminder_sent_at is null
      and ((b.session_date + b.start_time) at time zone 'Europe/Paris') > now()
      and ((b.session_date + b.start_time) at time zone 'Europe/Paris') <= now() + interval '24 hours'
    order by b.session_date,b.start_time
    for update skip locked
  loop
    select coalesce(np.reminders_24h,true) into v_player_enabled
    from public.notification_preferences np where np.user_id=v_booking.player_id;
    if not found then v_player_enabled := true; end if;

    select coalesce(np.reminders_24h,true) into v_coach_enabled
    from public.notification_preferences np where np.user_id=v_booking.coach_id;
    if not found then v_coach_enabled := true; end if;

    select coalesce(nullif(trim(p.first_name),''),'') into v_first_name
    from public.profiles p where p.id=v_booking.player_id;
    v_when := pg_catalog.to_char(v_booking.session_date,'DD/MM/YYYY') || ' à ' ||
      pg_catalog.to_char(v_booking.start_time,'HH24:MI');

    if v_player_enabled then
      insert into public.player_notifications(
        player_id,coach_id,notification_type,title,body,target_path,source_id
      ) values (
        v_booking.player_id,v_booking.coach_id,'booking_reminder',
        case when v_first_name<>'' then v_first_name||', ton cours est demain !' else 'Ton cours est demain !' end,
        'Rendez-vous demain le '||v_when||' · durée : '||v_booking.duration_minutes||
          ' min · court '||coalesce(v_booking.court_number::text,'à confirmer')||'.',
        'bookings',v_booking.id
      )
      on conflict (player_id,notification_type,coach_id,source_id)
        where source_id is not null do nothing;
    end if;

    if v_coach_enabled then
      insert into public.coach_notifications(
        coach_id,player_id,notification_type,title,body,target_path
      ) values (
        v_booking.coach_id,v_booking.player_id,'booking_reminder',
        'Cours particulier demain',
        'Rappel : un cours particulier avec '||coalesce(nullif(v_first_name,''),'ton joueur')||
          ' est prévu demain, le '||v_when||'.',
        'bookings'
      );
    end if;

    update public.booking_requests set reminder_sent_at=now() where id=v_booking.id;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$function$;

do $$
declare v_job record;
begin
  for v_job in select jobid from cron.job where command = 'select public.process_booking_reminders();'
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  perform cron.schedule(
    'coach-in-booking-reminders',
    '*/5 * * * *',
    'select public.process_booking_reminders();'
  );

  for v_job in select jobid from cron.job where command = 'select public.dispatch_due_coach_in_push();'
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  perform cron.schedule(
    'coach-in-push-retry',
    '* * * * *',
    'select public.dispatch_due_coach_in_push();'
  );
end;
$$;
