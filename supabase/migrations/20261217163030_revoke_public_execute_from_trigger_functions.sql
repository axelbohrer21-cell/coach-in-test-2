-- Trigger-only SECURITY DEFINER functions must not be callable as RPC endpoints.
-- PostgreSQL triggers execute these functions through their attached triggers;
-- revoking direct EXECUTE does not prevent trigger execution.
begin;

revoke all on function private.assert_private_booking_date_available()
  from public, anon, authenticated;

revoke all on function private.notify_player_video_analysis_shared()
  from public, anon, authenticated;

commit;
