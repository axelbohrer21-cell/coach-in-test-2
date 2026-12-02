-- Align database holiday windows with the frontend's Zone B 2026-2027 calendar.
-- Holidays end on the day before the official return to class.
create or replace function public.is_zone_b_school_holiday(p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select exists (
    select 1 from (values
      (date '2026-10-17', date '2026-11-01'),
      (date '2026-12-19', date '2027-01-03'),
      (date '2027-02-20', date '2027-03-07'),
      (date '2027-04-17', date '2027-05-02')
    ) as holidays(starts_on, ends_on)
    where p_date between starts_on and ends_on
  );
$function$;

-- The adult collective holiday list also had Easter Monday shifted by one week.
-- Replace only the obsolete literal in the existing trigger function, preserving
-- all other coach-specific rules already installed in this database.
do $migration$
declare
  v_definition text;
  v_old constant text := 'date ''2027-04-05''';
begin
  select pg_get_functiondef('public.guard_coach_in_schedule_dates()'::regprocedure)
  into v_definition;
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected obsolete Easter holiday date was not found in guard_coach_in_schedule_dates().';
  end if;
  v_definition := replace(v_definition, v_old, 'date ''2027-03-29''');
  execute v_definition;
end;
$migration$;

