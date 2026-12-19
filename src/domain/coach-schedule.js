// Le type de planning est une configuration explicite liée au compte authentifié.
// Aucun UUID de coach n'est codé en dur dans l'application.
const COACH_SCHEDULE_TYPES = new Set(['coach_a', 'coach_b']);

export function getCoachScheduleType(profile, user, settings = null) {
  if (profile?.role !== 'coach') return null;
  const authenticatedId = String(user?.id || '').trim();
  const profileId = String(profile?.id || '').trim();
  if (!authenticatedId || !profileId || authenticatedId !== profileId) return null;
  const value = String(settings?.coach_schedule_type || settings?.preferences?.coach_schedule_type || '').trim();
  return COACH_SCHEDULE_TYPES.has(value) ? value : null;
}
