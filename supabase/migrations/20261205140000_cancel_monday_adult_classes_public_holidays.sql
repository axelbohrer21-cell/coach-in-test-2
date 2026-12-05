-- Coach In: les cours collectifs adultes du lundi sont suspendus les jours fériés.
-- Corrige les anciennes séances déjà générées pour le lundi de Pâques 2027.
-- Le lundi de Pentecôte est également couvert si des séances existent.
update public.group_sessions g
set status = 'cancelled'
where g.session_date in (date '2027-03-29', date '2027-05-17')
  and g.status = 'scheduled'
  and g.series_id in (
    select s.id
    from public.group_course_series s
    join public.profiles p on p.id = s.coach_id
    where s.weekday = 1
      and s.title ilike 'Cours collectifs adultes%Lundi%'
      and p.role = 'coach'
      and p.first_name in ('Axel', 'Margaux')
  );
