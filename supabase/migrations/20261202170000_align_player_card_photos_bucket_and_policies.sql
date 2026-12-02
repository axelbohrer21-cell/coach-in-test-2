-- Keep the private player-card photo bucket available in TEST and PRODUCTION.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'player-card-photos',
  'player-card-photos',
  false,
  8388608,
  array['image/jpeg','image/png','image/webp']::text[]
)
on conflict (id) do update set
  name=excluded.name,
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists player_card_photos_coach_delete on storage.objects;
create policy player_card_photos_coach_delete
on storage.objects for delete to authenticated
using (
  bucket_id='player-card-photos'
  and coalesce(array_length(storage.foldername(name),1),0)=1
  and exists (
    select 1
    from public.coach_players cp
    join public.profiles c on c.id=cp.coach_id and c.role='coach' and c.archived_at is null
    where cp.player_id=(storage.foldername(name))[1]::uuid
      and cp.coach_id=(select auth.uid())
  )
);

drop policy if exists player_card_photos_coach_upload on storage.objects;
create policy player_card_photos_coach_upload
on storage.objects for insert to authenticated
with check (
  bucket_id='player-card-photos'
  and coalesce(array_length(storage.foldername(name),1),0)=1
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and exists (
    select 1
    from public.coach_players cp
    join public.profiles c on c.id=cp.coach_id and c.role='coach' and c.archived_at is null
    where cp.player_id=(storage.foldername(name))[1]::uuid
      and cp.coach_id=(select auth.uid())
  )
);

drop policy if exists player_card_photos_read on storage.objects;
create policy player_card_photos_read
on storage.objects for select to authenticated
using (
  bucket_id='player-card-photos'
  and coalesce(array_length(storage.foldername(name),1),0)=1
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (
    exists (
      select 1 from public.profiles p
      where p.id=(storage.foldername(name))[1]::uuid
        and p.id=(select auth.uid())
        and p.role='player' and p.archived_at is null
    )
    or exists (
      select 1 from public.coach_players cp
      join public.profiles c on c.id=cp.coach_id and c.role='coach' and c.archived_at is null
      where cp.player_id=(storage.foldername(name))[1]::uuid
        and cp.coach_id=(select auth.uid())
    )
  )
);
