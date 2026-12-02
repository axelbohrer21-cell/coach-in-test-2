-- Remove a duplicate guard: guard_booking_start_time_half_hour already
-- validates INSERT and UPDATE of start_time/status, including HH:00/HH:30.
drop trigger if exists booking_requests_half_hour_guard on public.booking_requests;
drop function if exists private.enforce_booking_half_hour_start();