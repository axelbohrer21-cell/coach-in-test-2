-- Coach In: create one private inbox thread per player/coach pair.
-- The primary coach gets an inbox entry at player signup. A player can activate
-- a second coach conversation from the Messages selector later.

alter table public.profiles
  add column if not exists primary_coach_id uuid references public.profiles(id) on delete set null;

create table if not exists public.coach_player_conversations (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (coach_id, player_id),
  check (coach_id <> player_id)
);

create index if not exists idx_coach_player_conversations_player
  on public.coach_player_conversations(player_id, created_at desc);

alter table public.coach_player_conversations enable row level security;
revoke all on public.coach_player_conversations from anon, authenticated;
grant select on public.coach_player_conversations to authenticated;

drop policy if exists coach_player_conversations_participant_read on public.coach_player_conversations;
drop policy if exists coach_player_conversations_participant_read on public.coach_player_conversations;
create policy coach_player_conversations_participant_read
on public.coach_player_conversations for select to authenticated
using (
  (
    coach_id = (select auth.uid()) and public.is_coach()
    and exists(select 1 from public.coach_players cp where cp.coach_id=coach_player_conversations.coach_id and cp.player_id=coach_player_conversations.player_id)
  )
  or (
    player_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'player' and p.archived_at is null
    )
    and exists(select 1 from public.coach_players cp where cp.coach_id=coach_player_conversations.coach_id and cp.player_id=coach_player_conversations.player_id)
  )
);

create or replace function public.activate_coach_player_conversation(p_coach_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player_id uuid := auth.uid();
begin
  if v_player_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_player_id and p.role = 'player' and p.archived_at is null
  ) then
    raise exception 'Action réservée à un joueur actif.';
  end if;

  if not exists (
    select 1 from public.profiles c
    where c.id = p_coach_id and c.role = 'coach' and c.archived_at is null
  ) then
    raise exception 'Coach indisponible.';
  end if;

  if not exists (
    select 1 from public.coach_players cp
    where cp.coach_id = p_coach_id and cp.player_id = v_player_id
  ) then
    raise exception 'Ce coach ne suit pas ce joueur.';
  end if;

  insert into public.coach_player_conversations(coach_id, player_id)
  values (p_coach_id, v_player_id)
  on conflict (coach_id, player_id) do nothing;
end;
$$;

revoke all on function public.activate_coach_player_conversation(uuid) from public;
grant execute on function public.activate_coach_player_conversation(uuid) to authenticated;

-- Keep the existing signup flow, and attach the selected primary coach to the
-- profile plus create the empty inbox thread immediately.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_role text := 'player';
  v_invite public.coach_referral_invites%rowtype;
  v_token text := nullif(new.raw_user_meta_data ->> 'coach_invite_token', '');
  v_primary_coach_key text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'primary_coach', '')));
  v_primary_coach_id uuid := null;
  v_primary_coach_count integer := 0;
begin
  if lower(coalesce(new.email,'')) = 'axel.bohrer21@gmail.com' then
    v_role := 'admin';
  elsif v_token is not null then
    select i.* into v_invite
    from public.coach_referral_invites i
    join public.profiles sponsor on sponsor.id=i.sponsor_coach_id
    where i.token::text=v_token and i.used_at is null and i.expires_at>now()
      and sponsor.role='coach' and sponsor.archived_at is null
    for update of i;
    if not found then raise exception 'Lien de parrainage coach invalide, expiré ou déjà utilisé.'; end if;
    v_role := 'coach';
  end if;

  if v_role = 'player' and v_primary_coach_key <> '' then
    if v_primary_coach_key not in ('axel','margaux') then
      raise exception 'Coach principal invalide. Choisis Axel ou Margaux.';
    end if;
    select count(*) into v_primary_coach_count
    from public.profiles c
    where c.role='coach' and c.archived_at is null
      and lower(btrim(coalesce(c.first_name,'')))=v_primary_coach_key;
    if v_primary_coach_count <> 1 then
      raise exception 'Le coach choisi est introuvable ou son compte est ambigu.';
    end if;
    select c.id into v_primary_coach_id
    from public.profiles c
    where c.role='coach' and c.archived_at is null
      and lower(btrim(coalesce(c.first_name,'')))=v_primary_coach_key;
  end if;

  insert into public.profiles(id,email,first_name,last_name,role,primary_coach_id)
  values(
    new.id,
    coalesce(new.email,''),
    coalesce(new.raw_user_meta_data ->> 'first_name',''),
    coalesce(new.raw_user_meta_data ->> 'last_name',''),
    v_role,
    v_primary_coach_id
  )
  on conflict(id) do update set
    email=excluded.email,
    role=case when lower(coalesce(new.email,''))='axel.bohrer21@gmail.com' then 'admin' else public.profiles.role end,
    primary_coach_id=coalesce(public.profiles.primary_coach_id,excluded.primary_coach_id);

  if v_primary_coach_id is not null and v_role='player' then
    insert into public.coach_player_conversations(coach_id,player_id)
    values(v_primary_coach_id,new.id)
    on conflict(coach_id,player_id) do nothing;
  end if;

  if v_token is not null and v_role='coach' then
    update public.coach_referral_invites set used_at=now(), referred_coach_id=new.id where id=v_invite.id;
    insert into public.coach_referrals(referred_coach_id,sponsor_coach_id,invite_id)
    values(new.id,v_invite.sponsor_coach_id,v_invite.id);
  end if;
  return new;
end;
$function$;

-- Backfill players created by the previous signup version, using the choice
-- already saved in their Auth metadata. Leave unknown preferences untouched.
update public.profiles p
set primary_coach_id = c.id
from auth.users u
join public.profiles c
  on c.role='coach'
 and c.archived_at is null
 and lower(btrim(coalesce(c.first_name,'')))=lower(btrim(coalesce(u.raw_user_meta_data ->> 'primary_coach','')))
where p.id=u.id
  and p.role='player'
  and p.primary_coach_id is null
  and lower(btrim(coalesce(u.raw_user_meta_data ->> 'primary_coach',''))) in ('axel','margaux')
  and (
    select count(*) from public.profiles same_name
    where same_name.role='coach' and same_name.archived_at is null
      and lower(btrim(coalesce(same_name.first_name,'')))=lower(btrim(coalesce(u.raw_user_meta_data ->> 'primary_coach','')))
  )=1;

insert into public.coach_player_conversations(coach_id,player_id)
select p.primary_coach_id,p.id
from public.profiles p
where p.role='player' and p.archived_at is null and p.primary_coach_id is not null
on conflict(coach_id,player_id) do nothing;

-- Preserve every existing private thread that already contains messages,
-- including the secondary coach conversations created before this change.
insert into public.coach_player_conversations(coach_id,player_id)
select distinct m.coach_id,m.player_id
from public.coach_player_messages m
join public.coach_players cp on cp.coach_id=m.coach_id and cp.player_id=m.player_id
on conflict(coach_id,player_id) do nothing;

-- A conversation is private to the coach/player pair after the player has
-- selected that coach. Both linked coaches remain available in the selector.
drop policy if exists messages_thread_read on public.coach_player_messages;
create policy messages_thread_read on public.coach_player_messages for select to authenticated
using (
  ((coach_id=(select auth.uid()) and public.is_coach())
   or (player_id=(select auth.uid())
       and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='player' and p.archived_at is null)
       and exists(select 1 from public.profiles c where c.id=coach_player_messages.coach_id and c.role='coach' and c.archived_at is null)))
  and exists(select 1 from public.coach_players cp where cp.coach_id=coach_player_messages.coach_id and cp.player_id=coach_player_messages.player_id)
  and exists(select 1 from public.coach_player_conversations cpc where cpc.coach_id=coach_player_messages.coach_id and cpc.player_id=coach_player_messages.player_id)
);

drop policy if exists messages_thread_insert on public.coach_player_messages;
create policy messages_thread_insert on public.coach_player_messages for insert to authenticated
with check (
  sender_id=(select auth.uid())
  and ((coach_id=(select auth.uid()) and public.is_coach())
   or (player_id=(select auth.uid())
       and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='player' and p.archived_at is null)
       and exists(select 1 from public.profiles c where c.id=coach_player_messages.coach_id and c.role='coach' and c.archived_at is null)))
  and exists(select 1 from public.coach_players cp where cp.coach_id=coach_player_messages.coach_id and cp.player_id=coach_player_messages.player_id)
  and exists(select 1 from public.coach_player_conversations cpc where cpc.coach_id=coach_player_messages.coach_id and cpc.player_id=coach_player_messages.player_id)
);

drop policy if exists coach_in_message_files_read on storage.objects;
create policy coach_in_message_files_read on storage.objects for select to authenticated
using (
  bucket_id='coach-in-attachments'
  and array_length(storage.foldername(name),1)>=2
  and exists(
    select 1 from public.coach_player_conversations cpc
    where cpc.coach_id=(storage.foldername(name))[1]::uuid
      and cpc.player_id=(storage.foldername(name))[2]::uuid
      and exists(select 1 from public.coach_players cp where cp.coach_id=cpc.coach_id and cp.player_id=cpc.player_id)
      and exists(select 1 from public.coach_players cp where cp.coach_id=cpc.coach_id and cp.player_id=cpc.player_id)
      and ((select auth.uid())=cpc.coach_id or (select auth.uid())=cpc.player_id)
  )
);

drop policy if exists coach_in_message_files_insert on storage.objects;
create policy coach_in_message_files_insert on storage.objects for insert to authenticated
with check (
  bucket_id='coach-in-attachments'
  and array_length(storage.foldername(name),1)>=2
  and exists(
    select 1 from public.coach_player_conversations cpc
    where cpc.coach_id=(storage.foldername(name))[1]::uuid
      and cpc.player_id=(storage.foldername(name))[2]::uuid
      and exists(select 1 from public.coach_players cp where cp.coach_id=cpc.coach_id and cp.player_id=cpc.player_id)
      and ((select auth.uid())=cpc.coach_id or (select auth.uid())=cpc.player_id)
  )
);

create or replace function public.mark_coach_in_message_read(p_message_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_message public.coach_player_messages%rowtype;
begin
 if auth.uid() is null then raise exception 'Connexion requise.'; end if;
 select * into v_message from public.coach_player_messages where id=p_message_id for update;
 if not found then raise exception 'Message introuvable.'; end if;
 if auth.uid()=v_message.sender_id then raise exception 'Seul le destinataire peut marquer ce message comme lu.'; end if;
 if auth.uid()=v_message.coach_id and not public.is_coach() then raise exception 'Accès refusé.'; end if;
 if auth.uid()=v_message.player_id and (
   not exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='player' and p.archived_at is null)
   or not exists(select 1 from public.profiles c where c.id=v_message.coach_id and c.role='coach' and c.archived_at is null)
 ) then raise exception 'Accès refusé.'; end if;
 if auth.uid() not in (v_message.coach_id,v_message.player_id) then raise exception 'Accès refusé.'; end if;
 if not exists(select 1 from public.coach_players cp where cp.coach_id=v_message.coach_id and cp.player_id=v_message.player_id) then raise exception 'Cette conversation n’est plus active.'; end if;
 if not exists(select 1 from public.coach_player_conversations cpc where cpc.coach_id=v_message.coach_id and cpc.player_id=v_message.player_id) then raise exception 'Cette conversation n’est pas activée.'; end if;
 update public.coach_player_messages set read_at=coalesce(read_at,now()) where id=p_message_id;
end;
$$;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='coach_player_conversations') then
    alter publication supabase_realtime add table public.coach_player_conversations;
  end if;
end;
$$;
