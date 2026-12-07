alter table public.training_sessions
  add column if not exists recurrence_group_id uuid;

create index if not exists training_sessions_recurrence_group_idx
  on public.training_sessions (recurrence_group_id)
  where recurrence_group_id is not null;
