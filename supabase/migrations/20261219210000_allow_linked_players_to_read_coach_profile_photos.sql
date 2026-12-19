-- Allow an authenticated player to read only the profile photo of a coach
-- who is currently linked to that player. Coach-owned read policy remains intact.
drop policy if exists coach_profile_photos_read_linked_players on storage.objects;
create policy coach_profile_photos_read_linked_players
on storage.objects
for select
to authenticated
using (
  bucket_id = 'coach-profile-photos'
  and coalesce(array_length(storage.foldername(name), 1), 0) = 1
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  and exists (
    select 1
    from public.coach_players cp
    join public.profiles coach_profile on coach_profile.id = cp.coach_id
    where cp.coach_id = ((storage.foldername(name))[1])::uuid
      and cp.player_id = (select auth.uid())
      and coach_profile.role = 'coach'
      and coach_profile.archived_at is null
  )
);

-- Expose only the minimal photo field for coaches linked to the authenticated player.
-- SECURITY DEFINER is constrained to auth.uid() and returns no other profile fields.
create or replace function public.get_linked_coach_profile_photos()
returns table (coach_id uuid, avatar_url text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select cp.coach_id, p.avatar_url
  from public.coach_players cp
  join public.profiles p on p.id = cp.coach_id
  where cp.player_id = (select auth.uid())
    and p.role = 'coach'
    and p.archived_at is null;
$$;

revoke all on function public.get_linked_coach_profile_photos() from public, anon;
grant execute on function public.get_linked_coach_profile_photos() to authenticated;

  and exists (
    select 1
    from public.coach_players cp
    join public.profiles coach_profile on coach_profile.id = cp.coach_id
    where cp.coach_id = ((storage.foldername(name))[1])::uuid
      and cp.player_id = (select auth.uid())
      and coach_profile.role = 'coach'
      and coach_profile.archived_at is null
  )
);

-- Expose only the minimal photo field for coaches linked to the authenticated player.
-- SECURITY DEFINER is constrained to auth.uid() and returns no other profile fields.
create or replace function public.get_linked_coach_profile_photos()
returns table (coach_id uuid, avatar_url text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select cp.coach_id, p.avatar_url
  from public.coach_players cp
  join public.profiles p on p.id = cp.coach_id
  where cp.player_id = (select auth.uid())
    and p.role = 'coach'
    and p.archived_at is null;
$$;

revoke all on function public.get_linked_coach_profile_photos() from public, anon;
grant execute on function public.get_linked_coach_profile_photos() to authenticated;
