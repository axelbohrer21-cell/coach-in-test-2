alter table public.coach_settings
  add column if not exists phone text,
  add column if not exists professional_title text,
  add column if not exists bio text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.coach_settings'::regclass
      and conname = 'coach_settings_phone_length_check'
  ) then
    alter table public.coach_settings
      add constraint coach_settings_phone_length_check
      check (phone is null or char_length(btrim(phone)) <= 40);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.coach_settings'::regclass
      and conname = 'coach_settings_professional_title_length_check'
  ) then
    alter table public.coach_settings
      add constraint coach_settings_professional_title_length_check
      check (professional_title is null or char_length(btrim(professional_title)) <= 100);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.coach_settings'::regclass
      and conname = 'coach_settings_bio_length_check'
  ) then
    alter table public.coach_settings
      add constraint coach_settings_bio_length_check
      check (bio is null or char_length(btrim(bio)) <= 1000);
  end if;
end
$$;

create or replace function public.update_own_coach_profile(
  p_first_name text,
  p_last_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_first_name text := btrim(coalesce(p_first_name, ''));
  v_last_name text := btrim(coalesce(p_last_name, ''));
  v_result jsonb;
begin
  if v_user_id is null or not private.is_coach() then
    raise exception 'Coach account required';
  end if;
  if char_length(v_first_name) < 1 or char_length(v_first_name) > 80 then
    raise exception 'First name must contain between 1 and 80 characters';
  end if;
  if char_length(v_last_name) < 1 or char_length(v_last_name) > 80 then
    raise exception 'Last name must contain between 1 and 80 characters';
  end if;

  update public.profiles
  set first_name = v_first_name,
      last_name = v_last_name
  where id = v_user_id
    and role = 'coach'
  returning jsonb_build_object(
    'first_name', first_name,
    'last_name', last_name
  ) into v_result;

  if v_result is null then
    raise exception 'Coach profile not found';
  end if;
  return v_result;
end;
$$;

revoke all on function public.update_own_coach_profile(text, text)
  from public, anon, authenticated;
grant execute on function public.update_own_coach_profile(text, text)
  to authenticated;
