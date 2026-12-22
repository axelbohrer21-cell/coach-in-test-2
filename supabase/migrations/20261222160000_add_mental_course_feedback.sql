-- Coach feedback on a submitted mental course.
-- PREPARED ONLY: this file must not be applied to production without explicit approval.
-- One editable coach feedback per player course submission; the player can read it,
-- but only the linked primary coach can create or update it.

create table if not exists public.mental_course_feedback (
  response_id uuid primary key
    references public.mental_course_responses(id) on delete cascade,
  player_id uuid not null references auth.users(id) on delete cascade,
  coach_id uuid not null references auth.users(id) on delete cascade,
  feedback text not null
    constraint mental_course_feedback_text_length
    check (char_length(btrim(feedback)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mental_course_feedback_player_updated_idx
  on public.mental_course_feedback (player_id, updated_at desc);

create index if not exists mental_course_feedback_coach_updated_idx
  on public.mental_course_feedback (coach_id, updated_at desc);

alter table public.mental_course_feedback enable row level security;

drop policy if exists mental_course_feedback_select_participant
  on public.mental_course_feedback;
create policy mental_course_feedback_select_participant
  on public.mental_course_feedback
  for select
  to authenticated
  using (
    (
      player_id = auth.uid()
      and exists (
        select 1
        from public.mental_course_responses r
        where r.id = mental_course_feedback.response_id
          and r.player_id = auth.uid()
      )
    )
    or
    (
      coach_id = auth.uid()
      and exists (
        select 1
        from public.mental_course_responses r
        join public.profiles p on p.id = r.player_id
        join public.coach_players cp
          on cp.player_id = r.player_id
         and cp.coach_id = auth.uid()
        where r.id = mental_course_feedback.response_id
          and r.player_id = mental_course_feedback.player_id
          and r.coach_id = auth.uid()
          and p.primary_coach_id = auth.uid()
      )
    )
  );

drop policy if exists mental_course_feedback_insert_primary_coach
  on public.mental_course_feedback;
create policy mental_course_feedback_insert_primary_coach
  on public.mental_course_feedback
  for insert
  to authenticated
  with check (
    coach_id = auth.uid()
    and exists (
      select 1
      from public.mental_course_responses r
      join public.profiles p on p.id = r.player_id
      join public.coach_players cp
        on cp.player_id = r.player_id
       and cp.coach_id = auth.uid()
      where r.id = mental_course_feedback.response_id
        and r.player_id = mental_course_feedback.player_id
        and r.coach_id = auth.uid()
        and p.primary_coach_id = auth.uid()
    )
  );

drop policy if exists mental_course_feedback_update_primary_coach
  on public.mental_course_feedback;
create policy mental_course_feedback_update_primary_coach
  on public.mental_course_feedback
  for update
  to authenticated
  using (
    coach_id = auth.uid()
    and exists (
      select 1
      from public.mental_course_responses r
      join public.profiles p on p.id = r.player_id
      join public.coach_players cp
        on cp.player_id = r.player_id
       and cp.coach_id = auth.uid()
      where r.id = mental_course_feedback.response_id
        and r.player_id = mental_course_feedback.player_id
        and r.coach_id = auth.uid()
        and p.primary_coach_id = auth.uid()
    )
  )
  with check (
    coach_id = auth.uid()
    and exists (
      select 1
      from public.mental_course_responses r
      join public.profiles p on p.id = r.player_id
      join public.coach_players cp
        on cp.player_id = r.player_id
       and cp.coach_id = auth.uid()
      where r.id = mental_course_feedback.response_id
        and r.player_id = mental_course_feedback.player_id
        and r.coach_id = auth.uid()
        and p.primary_coach_id = auth.uid()
    )
  );

create or replace function public.set_mental_course_feedback_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists set_mental_course_feedback_updated_at
  on public.mental_course_feedback;
create trigger set_mental_course_feedback_updated_at
  before update on public.mental_course_feedback
  for each row
  execute function public.set_mental_course_feedback_updated_at();

revoke all on table public.mental_course_feedback from anon;
grant select, insert, update on table public.mental_course_feedback to authenticated;
