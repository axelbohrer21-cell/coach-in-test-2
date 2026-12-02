-- The combined coach/player SELECT policies already cover the same access.
-- Removing the three extra player-only policies keeps the two environments aligned
-- without reducing the verified player's access to their own profile/evaluations.
drop policy if exists evaluations_player_select on public.evaluations;
drop policy if exists profiles_select_self on public.profiles;
drop policy if exists training_sessions_player_select on public.training_sessions;
