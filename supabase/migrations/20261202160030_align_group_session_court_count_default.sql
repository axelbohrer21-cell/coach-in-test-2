-- Match TEST behavior: new group-session rows default to one court.
-- Historical unknown counts remain NULL and continue to block private bookings.
alter table public.group_sessions alter column court_count set default 1;
