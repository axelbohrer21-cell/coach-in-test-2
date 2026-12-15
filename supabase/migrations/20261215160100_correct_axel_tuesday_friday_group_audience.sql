-- Correction ciblée des publics des cours collectifs d'Axel.
-- Les horaires, terrains et regroupements ne sont pas modifiés.
-- Lundi est volontairement conservé à l'identique, conformément à la décision validée par l'utilisateur.
begin;

do $$
declare
  target_count integer;
begin
  select count(*) into target_count
  from public.group_course_series
  where coach_id = '74e1b0cf-10ff-46b4-86ca-d0287d24076d'::uuid
    and active = true
    and (
      (weekday = 2 and start_time = '17:30'::time and end_time = '19:00'::time)
      or
      (weekday = 5 and start_time >= '17:30'::time and end_time <= '20:00'::time)
    )
    and audience = 'adultes';

  if target_count <> 5 then
    raise exception 'Correction interrompue : 5 séries adultes attendues mardi/vendredi, % trouvées', target_count;
  end if;
end $$;

update public.group_course_series
set audience = 'enfants',
    title = regexp_replace(title, '^Cours collectifs adultes', 'Cours collectifs enfants'),
    target_sessions = 30
where coach_id = '74e1b0cf-10ff-46b4-86ca-d0287d24076d'::uuid
  and active = true
  and audience = 'adultes'
  and (
    (weekday = 2 and start_time = '17:30'::time and end_time = '19:00'::time)
    or
    (weekday = 5 and start_time >= '17:30'::time and end_time <= '20:00'::time)
  );

commit;
