alter table public.profiles
  add column if not exists player_card_tier text,
  add column if not exists player_card_rating integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_player_card_tier_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_player_card_tier_check
      check (player_card_tier is null or player_card_tier in ('bronze','silver','gold','platinum'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_player_card_rating_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_player_card_rating_check
      check (player_card_rating is null or player_card_rating between 0 and 100);
  end if;
end $$;

grant select (player_card_tier, player_card_rating) on public.profiles to authenticated;
grant update (player_card_tier, player_card_rating) on public.profiles to authenticated;

comment on column public.profiles.player_card_tier is
  'Coach-controlled shared player card tier override; null means derive from evaluation score.';
comment on column public.profiles.player_card_rating is
  'Coach-controlled shared player card overall rating override from 0 to 100; null means derive from evaluations.';
