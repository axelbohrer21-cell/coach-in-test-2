-- Index the profiles.primary_coach_id foreign key for coach/player relationship lookups.
-- Additive and safe: no rows, relationships, policies, or permissions are changed.
create index if not exists idx_profiles_primary_coach_id
  on public.profiles (primary_coach_id);
