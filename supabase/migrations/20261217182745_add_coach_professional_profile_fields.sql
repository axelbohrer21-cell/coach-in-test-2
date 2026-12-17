-- Coach-owned contact and professional presentation fields.
-- These remain private to the authenticated coach through coach_settings RLS.
alter table public.coach_settings
  add column if not exists phone text,
  add column if not exists professional_title text,
  add column if not exists bio text;

comment on column public.coach_settings.phone is
  'Private contact phone number for the owning coach.';
comment on column public.coach_settings.professional_title is
  'Private professional title/presentation for the owning coach.';
comment on column public.coach_settings.bio is
  'Private professional biography for the owning coach.';
