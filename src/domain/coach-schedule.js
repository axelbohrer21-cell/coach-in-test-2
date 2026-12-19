// Identifiants stables déjà utilisés par les gardes SQL de Coach In.
// Ne jamais déduire le type de planning du prénom, de l’e-mail ou d’une préférence modifiable.
const COACH_SCHEDULE_TYPE_BY_ID = Object.freeze({
  '74e1b0cf-10ff-46b4-86ca-d0287d24076d': 'coach_a',
  'e9aae5ee-3731-4a28-a023-85567724b674': 'coach_b',
  // Comptes synthétiques du projet Supabase de préproduction uniquement.
  '080c4568-6140-4ba0-8252-8fcdb023a64d': 'coach_a',
  '5360a637-eed3-4201-87f0-437f67baffac': 'coach_b'
});

export function getCoachScheduleType(profile, user) {
  if (profile?.role !== 'coach') return null;
  const profileId = String(profile?.id || '').trim();
  const authenticatedId = String(user?.id || '').trim();
  if (!profileId || !authenticatedId || profileId !== authenticatedId) return null;
  return COACH_SCHEDULE_TYPE_BY_ID[profileId] || null;
}
