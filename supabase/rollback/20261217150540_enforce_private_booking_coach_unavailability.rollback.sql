-- Rollback for 20261217150540_enforce_private_booking_coach_unavailability.sql
-- Removes only the booking-absence guard introduced by that migration.

drop trigger if exists booking_requests_00_coach_unavailability_guard
  on public.booking_requests;

drop function if exists private.enforce_coach_unavailability_for_booking();
