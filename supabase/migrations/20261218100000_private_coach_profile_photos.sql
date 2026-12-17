-- Private coach profile photos. Each coach can manage only files in their own UUID folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'coach-profile-photos',
  'coach-profile-photos',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp']::text[]
)
on conflict (id) do update set
  name=excluded.name,
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists coach_profile_photos_insert_own on storage.objects;
create policy coach_profile_photos_insert_own
on storage.objects for insert to authenticated
with check (
  bucket_id='coach-profile-photos'
  and coalesce(array_length(storage.foldername(name),1),0)=1
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and (storage.filename(name) ~* '^[0-9a-f-]{36}\\.(jpg|jpeg|png|webp)$')
  and exists (
    select 1 from public.profiles p
    where p.id=(select auth.uid()) and p.role='coach' and p.archived_at is null
  )
);

drop policy if exists coach_profile_photos_read_own on storage.objects;
create policy coach_profile_photos_read_own
on storage.objects for select to authenticated
using (
  bucket_id='coach-profile-photos'
  and coalesce(array_length(storage.foldername(name),1),0)=1
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.profiles p
    where p.id=(select auth.uid()) and p.role='coach' and p.archived_at is null
  )
);

drop policy if exists coach_profile_photos_delete_own on storage.objects;
create policy coach_profile_photos_delete_own
on storage.objects for delete to authenticated
using (
  bucket_id='coach-profile-photos'
  and coalesce(array_length(storage.foldername(name),1),0)=1
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.profiles p
    where p.id=(select auth.uid()) and p.role='coach' and p.archived_at is null
  )
);

create or replace function public.update_coach_profile(
  p_first_name text,
  p_last_name text,
  p_avatar_url text default null
)
returns table (
  id uuid,
  first_name text,
  last_name text,
  avatar_url text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avatar_url text := nullif(pg_catalog.btrim(p_avatar_url), '');
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '28000';
  end if;
  if nullif(pg_catalog.btrim(p_first_name), '') is null
     or nullif(pg_catalog.btrim(p_last_name), '') is null then
    raise exception 'Le prénom et le nom sont obligatoires.' using errcode = '22023';
  end if;
  if pg_catalog.char_length(pg_catalog.btrim(p_first_name)) > 80
     or pg_catalog.char_length(pg_catalog.btrim(p_last_name)) > 80 then
    raise exception 'Le prénom et le nom ne doivent pas dépasser 80 caractères.' using errcode = '22023';
  end if;
  if v_avatar_url is not null and (
    pg_catalog.char_length(v_avatar_url) > 2048
    or (
      v_avatar_url !~ '^https://'
      and v_avatar_url !~ ('^storage:coach-profile-photos:' || auth.uid()::text || '/[0-9a-f-]{36}\\.(jpg|jpeg|png|webp)$')
    )
  ) then
    raise exception 'La photo doit être une adresse HTTPS ou un fichier privé du compte coach.' using errcode = '22023';
  end if;
  return query
    update public.profiles as p
       set first_name = pg_catalog.btrim(p_first_name),
           last_name = pg_catalog.btrim(p_last_name),
           avatar_url = v_avatar_url
     where p.id = auth.uid()
       and p.role = 'coach'
       and p.archived_at is null
    returning p.id, p.first_name, p.last_name, p.avatar_url;
  if not found then
    raise exception 'Ce compte ne possède pas les droits de modification du profil coach.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.update_coach_profile(text,text,text) from public, anon;
grant execute on function public.update_coach_profile(text,text,text) to authenticated;
