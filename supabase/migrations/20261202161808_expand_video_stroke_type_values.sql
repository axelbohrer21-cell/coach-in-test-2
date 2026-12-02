-- Align the database constraint with the video-analysis form and keep legacy "service".
alter table public.coach_video_analyses
  drop constraint if exists coach_video_analyses_stroke_type_check;

alter table public.coach_video_analyses
  add constraint coach_video_analyses_stroke_type_check
  check (stroke_type = any (array[
    'general'::text,
    'service'::text,
    'serve'::text,
    'forehand'::text,
    'backhand'::text,
    'volley'::text,
    'return'::text,
    'footwork'::text,
    'slice'::text,
    'smash'::text
  ]));

comment on constraint coach_video_analyses_stroke_type_check on public.coach_video_analyses is
  'Includes every stroke type offered by the Coach In video-analysis form and preserves legacy service rows.';
