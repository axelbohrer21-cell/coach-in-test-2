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

export function formatCoachDate(value, timeZone, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '—';
  const safeTimeZone = normalizeCoachTimeZone(timeZone);
  return new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: safeTimeZone }).format(date);
}
