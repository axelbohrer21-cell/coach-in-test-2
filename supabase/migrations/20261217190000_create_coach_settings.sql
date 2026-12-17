-- Coach-owned operational preferences. This table must never hold roles,
-- booking invariants, coach identifiers or security permissions.
create table if not exists public.coach_settings (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  timezone text not null default 'Europe/Paris',
  updated_at timestamptz not null default now()
);

alter table public.coach_settings
  add column if not exists timezone text not null default 'Europe/Paris',
  add column if not exists updated_at timestamptz not null default now();

alter table public.coach_settings enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'coach_settings'
      and policyname = 'coach_settings_owner_all'
  ) then
    create policy coach_settings_owner_all
      on public.coach_settings
      for all
      to authenticated
      using (coach_id = (select auth.uid()) and private.is_coach())
      with check (coach_id = (select auth.uid()) and private.is_coach());
  end if;
end
$$;

grant select, insert, update on public.coach_settings to authenticated;
revoke all on public.coach_settings from anon;
