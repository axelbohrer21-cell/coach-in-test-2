-- Coaches may edit only their own presentation fields through this RPC.
-- Role, admin status, email, ownership and coach-player links are never writable here.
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
    or v_avatar_url !~ '^https://'
  ) then
    raise exception 'La photo doit utiliser une adresse HTTPS valide.' using errcode = '22023';
  end if;

  return query
    update public.profiles as p
       set first_name = pg_catalog.btrim(p_first_name),
           last_name = pg_catalog.btrim(p_last_name),
           avatar_url = v_avatar_url
     where p.id = auth.uid()
       and p.role = 'coach'
    returning p.id, p.first_name, p.last_name, p.avatar_url;

  if not found then
    raise exception 'Ce compte ne possède pas les droits de modification du profil coach.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.update_coach_profile(text,text,text)
  from public, anon;
grant execute on function public.update_coach_profile(text,text,text)
  to authenticated;
