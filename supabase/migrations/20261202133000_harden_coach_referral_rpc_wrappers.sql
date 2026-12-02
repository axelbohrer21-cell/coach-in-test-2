-- Keep public RPCs as SECURITY INVOKER wrappers. Privileged logic lives in
-- the non-exposed private schema, where each function enforces its own contract.

create or replace function private.create_coach_referral_invite()
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_link_id uuid;
begin
  if v_user_id is null then
    raise exception 'Connexion requise.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.role = 'coach' and p.archived_at is null
  ) then
    raise exception 'Seul un coach actif peut parrainer un nouveau coach.';
  end if;

  insert into public.coach_referral_links(sponsor_coach_id)
  values(v_user_id)
  on conflict (sponsor_coach_id) do nothing;

  select id into v_link_id
  from public.coach_referral_links
  where sponsor_coach_id = v_user_id;

  perform private.rotate_coach_referral_link(v_link_id);
  return v_link_id::text;
end;
$function$;

create or replace function private.resolve_coach_referral_link(p_link_id uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_token text;
begin
  select i.token::text
    into v_token
  from public.coach_referral_links l
  join public.coach_referral_invites i
    on i.id = l.current_invite_id
  join public.profiles p
    on p.id = l.sponsor_coach_id
  where l.id = p_link_id
    and p.role = 'coach'
    and p.archived_at is null
    and i.used_at is null
    and i.expires_at > now();

  return v_token;
end;
$function$;

grant usage on schema private to anon, authenticated;
revoke all on function private.create_coach_referral_invite() from public, anon, authenticated;
revoke all on function private.resolve_coach_referral_link(uuid) from public, anon, authenticated;
grant execute on function private.create_coach_referral_invite() to authenticated;
grant execute on function private.resolve_coach_referral_link(uuid) to anon, authenticated;

create or replace function public.create_coach_referral_invite()
returns text
language sql
security invoker
set search_path to ''
as $function$
  select private.create_coach_referral_invite();
$function$;

create or replace function public.resolve_coach_referral_link(p_link_id uuid)
returns text
language sql
security invoker
set search_path to ''
as $function$
  select private.resolve_coach_referral_link(p_link_id);
$function$;

revoke all on function public.create_coach_referral_invite() from public, anon, authenticated;
revoke all on function public.resolve_coach_referral_link(uuid) from public, anon, authenticated;
grant execute on function public.create_coach_referral_invite() to authenticated;
grant execute on function public.resolve_coach_referral_link(uuid) to anon, authenticated;

comment on function public.create_coach_referral_invite() is
  'Public SECURITY INVOKER wrapper for the private coach referral invite operation.';
comment on function public.resolve_coach_referral_link(uuid) is
  'Public SECURITY INVOKER wrapper for anonymous-safe referral link resolution.';
