-- The canonical booking_requests_date_availability_guard already enforces
-- school holidays, public holidays and coach unavailability for pending/accepted
-- requests. The older generic trigger re-ran the date check for every status,
-- which could block cancellation/status updates for historical holiday bookings.
-- Keep guard_coach_in_schedule_dates() attached to training/group sessions.

drop trigger if exists guard_booking_request_dates on public.booking_requests;
