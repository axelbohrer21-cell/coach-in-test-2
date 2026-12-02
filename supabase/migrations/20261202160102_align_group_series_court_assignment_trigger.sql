-- Match TEST: group-course series never carry a fixed court assignment.
drop trigger if exists group_course_series_no_court_assignment on public.group_course_series;
create trigger group_course_series_no_court_assignment
before insert or update on public.group_course_series
for each row execute function private.clear_group_course_court_assignment();
