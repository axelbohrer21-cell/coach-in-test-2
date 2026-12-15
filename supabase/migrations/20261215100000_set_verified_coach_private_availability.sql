-- Disponibilités de cours particuliers validées pour Axel et Margaux.
-- Les cours collectifs restent gérés par group_course_series/group_sessions.
-- Les anciennes plages sont désactivées (non supprimées) pour conserver l'historique.
begin;

do $$
begin
  if not exists (
    select 1 from public.profiles
    where id = '74e1b0cf-10ff-46b4-86ca-d0287d24076d'::uuid
      and role = 'coach' and first_name = 'Axel'
  ) then
    raise exception 'Coach Axel introuvable : disponibilité non modifiée';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = 'e9aae5ee-3731-4a28-a023-85567724b674'::uuid
      and role = 'coach' and first_name = 'Margaux'
  ) then
    raise exception 'Coach Margaux introuvable : disponibilité non modifiée';
  end if;
end $$;

update public.coach_weekly_availability
set active = false, updated_at = now()
where coach_id in (
  '74e1b0cf-10ff-46b4-86ca-d0287d24076d'::uuid,
  'e9aae5ee-3731-4a28-a023-85567724b674'::uuid
)
and active = true;

-- Axel — disponibilités privées mises à jour selon la validation du 15/12/2026.
insert into public.coach_weekly_availability
  (coach_id, weekday, start_time, end_time, court_number, active)
values
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 1, '08:00', '17:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 1, '21:00', '22:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 2, '08:00', '17:30', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 2, '20:30', '22:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 3, '08:00', '09:30', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 3, '12:30', '14:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 3, '21:00', '22:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 4, '08:00', '17:30', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 4, '19:00', '22:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 5, '08:00', '17:30', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 5, '20:00', '22:00', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 6, '08:00', '09:30', null, true),
  ('74e1b0cf-10ff-46b4-86ca-d0287d24076d', 6, '14:30', '20:00', null, true);

-- Margaux — plages libres du complexe entre ses cours collectifs.
insert into public.coach_weekly_availability
  (coach_id, weekday, start_time, end_time, court_number, active)
values
  ('e9aae5ee-3731-4a28-a023-85567724b674', 1, '08:00', '18:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 1, '21:00', '22:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 2, '08:00', '12:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 2, '14:00', '17:30', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 2, '20:30', '22:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 3, '08:00', '09:30', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 3, '12:30', '13:30', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 3, '21:00', '22:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 4, '08:00', '18:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 4, '19:30', '22:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 5, '08:00', '22:00', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 6, '08:00', '09:30', null, true),
  ('e9aae5ee-3731-4a28-a023-85567724b674', 6, '12:00', '20:00', null, true);

commit;
