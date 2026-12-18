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

export function normalizeCoachProfileName({ firstName, lastName } = {}) {
  const normalizedFirstName = String(firstName || '').trim();
  const normalizedLastName = String(lastName || '').trim();
  if (!normalizedFirstName || normalizedFirstName.length > 80) {
    throw new Error('Le prénom doit contenir entre 1 et 80 caractères.');
  }
  if (!normalizedLastName || normalizedLastName.length > 80) {
    throw new Error('Le nom doit contenir entre 1 et 80 caractères.');
  }
  return { firstName: normalizedFirstName, lastName: normalizedLastName };
}

export function normalizeCoachProfileDetails({ phone, professionalTitle, bio } = {}) {
  const normalizedPhone = String(phone || '').trim();
  const normalizedTitle = String(professionalTitle || '').trim();
  const normalizedBio = String(bio || '').trim();
  if (normalizedPhone.length > 40) throw new Error('Le téléphone est limité à 40 caractères.');
  if (normalizedTitle.length > 100) throw new Error('La présentation professionnelle est limitée à 100 caractères.');
  if (normalizedBio.length > 1000) throw new Error('La biographie est limitée à 1 000 caractères.');
  return {
    phone: normalizedPhone || null,
    professionalTitle: normalizedTitle || null,
    bio: normalizedBio || null
  };
}

const HOME = new Set(['dashboard','planning','players','sessions','notifications']);
const AGES = new Set(['4-6','7-10','11-14','15-17','adult']);
const LEVELS = new Set(['debutant','intermediaire','competition']);
const GEAR = new Set(['basic','club','minimal']);
export function normalizeCoachAppPreferences(v = {}) {
 const x = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
 return {home_page:HOME.has(x.home_page)?x.home_page:'dashboard', physical_age_group:AGES.has(x.physical_age_group)?x.physical_age_group:'11-14', physical_level:LEVELS.has(x.physical_level)?x.physical_level:'intermediaire', physical_equipment:GEAR.has(x.physical_equipment)?x.physical_equipment:'basic'};
}
