-- Per-coach UI and workflow defaults only; never booking invariants or permissions.
alter table public.coach_settings add column if not exists preferences jsonb not null default '{}'::jsonb;
comment on column public.coach_settings.preferences is 'Per-coach UI and workflow defaults only; must not contain booking invariants or permissions.';
