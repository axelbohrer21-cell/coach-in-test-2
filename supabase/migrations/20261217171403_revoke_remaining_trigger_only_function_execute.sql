-- Trigger-only SECURITY DEFINER functions must not be callable as RPC endpoints.
-- PostgreSQL invokes these functions through their attached triggers; revoking
-- direct EXECUTE does not prevent trigger execution.
begin;

revoke all on function private.sync_player_to_core_coaches()
  from public, anon, authenticated;

revoke all on function private.validate_coach_b_group_schedule()
  from public, anon, authenticated;

revoke all on function private.validate_coach_b_group_session_schedule()
  from public, anon, authenticated;

commit;
