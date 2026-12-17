// Mapping stable des comptes coachs vers leur planning collectif.
// Ne pas déduire l'identité à partir du prénom ou de l'adresse e-mail.
const COACH_SCHEDULE_TYPE_BY_ID = Object.freeze({
  '74e1b0cf-10ff-46b4-86ca-d0287d24076d': 'coach_a',
  'e9aae5ee-3731-4a28-a023-85567724b674': 'coach_b'
});

export function getCoachScheduleType(profile, user) {
  if (profile?.role !== 'coach') return null;
  const coachId = String(profile?.id || user?.id || '').trim();
  return COACH_SCHEDULE_TYPE_BY_ID[coachId] || null;
}
