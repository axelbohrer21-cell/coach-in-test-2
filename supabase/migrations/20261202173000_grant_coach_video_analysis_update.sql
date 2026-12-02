-- RLS already limits updates to the owning coach and linked player; grant the table privilege required by the client update calls.
grant update on table public.coach_video_analyses to authenticated;
