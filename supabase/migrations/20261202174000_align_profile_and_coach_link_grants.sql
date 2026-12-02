-- Restore the client privilege required for coach edits to linked player profiles.
-- Row-level policies still restrict which profile rows can be changed.
grant update on table public.profiles to authenticated;

-- Coach/player links are managed only through controlled RPCs and the manage-coaches Edge Function.
revoke insert, update, delete on table public.coach_players from public, anon, authenticated;
grant select on table public.coach_players to authenticated;

-- Favorites use INSERT/DELETE only; no UPDATE policy exists or is needed.
revoke update on table public.coach_session_favorites from public, anon, authenticated;
