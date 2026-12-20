-- Enforce the Coach In 20-second source-video limit at the database boundary.
-- Existing rows are checked before changing the constraint; no data is modified.
do $$
begin
  if exists (
    select 1
    from public.coach_video_analyses
    where duration_seconds is not null
      and (duration_seconds <= 0 or duration_seconds > 20)
  ) then
    raise exception 'Migration aborted: coach_video_analyses contains a duration outside the allowed 0-20 second range.';
  end if;
end
$$;

alter table public.coach_video_analyses
  drop constraint if exists coach_video_duration_valid;

alter table public.coach_video_analyses
  add constraint coach_video_duration_valid
  check (duration_seconds is null or (duration_seconds > 0 and duration_seconds <= 20));

comment on constraint coach_video_duration_valid on public.coach_video_analyses
  is 'Coach In source videos must have a known positive duration of no more than 20 seconds.';
