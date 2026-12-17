export function normalizeCoachTimeZone(value) {
  const timeZone = String(value || '').trim();
  if (!timeZone) throw new Error('Choisis un fuseau horaire.');
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone }).format(new Date(0));
  } catch {
    throw new Error('Ce fuseau horaire n’est pas reconnu.');
  }
  return timeZone;
}
