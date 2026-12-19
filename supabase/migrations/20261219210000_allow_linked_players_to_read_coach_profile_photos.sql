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
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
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
