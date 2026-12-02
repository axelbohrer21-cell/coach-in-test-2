-- Align private video storage write policies with the validated TEST definitions.
drop policy if exists coach_in_videos_delete on storage.objects;
create policy coach_in_videos_delete on storage.objects for delete to authenticated using ((bucket_id = 'coach-in-videos'::text) AND (COALESCE(array_length(storage.foldername(name), 1), 0) >= 3) AND ((storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND ((storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND ((storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND (EXISTS ( SELECT 1
   FROM coach_video_analyses a
  WHERE ((a.coach_id = ( SELECT auth.uid() AS uid)) AND (a.coach_id = ((storage.foldername(objects.name))[1])::uuid) AND (a.player_id = ((storage.foldername(objects.name))[2])::uuid) AND (a.id = ((storage.foldername(objects.name))[3])::uuid) AND private.is_coach()))));

drop policy if exists coach_in_videos_insert on storage.objects;
create policy coach_in_videos_insert on storage.objects for insert to authenticated with check ((bucket_id = 'coach-in-videos'::text) AND (COALESCE(array_length(storage.foldername(name), 1), 0) >= 3) AND ((storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND ((storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND ((storage.foldername(name))[3] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND (EXISTS ( SELECT 1
   FROM ((coach_players cp
     JOIN profiles c ON (((c.id = cp.coach_id) AND (c.role = 'coach'::text) AND (c.archived_at IS NULL))))
     JOIN profiles p ON (((p.id = cp.player_id) AND (p.role = 'player'::text) AND (p.archived_at IS NULL))))
  WHERE ((cp.coach_id = ((storage.foldername(objects.name))[1])::uuid) AND (cp.player_id = ((storage.foldername(objects.name))[2])::uuid) AND (cp.coach_id = ( SELECT auth.uid() AS uid)) AND private.is_coach()))));

