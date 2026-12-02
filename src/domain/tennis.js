/** Règles métier pures : testables sans navigateur ni Supabase. */
export const EVALUATION_SECTORS = Object.freeze([
  { key: 'technical_score', label: 'Technique' },
  { key: 'tactical_score', label: 'Tactique' },
  { key: 'physical_score', label: 'Physique' },
  { key: 'mental_score', label: 'Mental' }
]);

export function calculateAverage(scores) {
  const values = EVALUATION_SECTORS.map(({ key }) => scores?.[key])
    .filter(value => value !== null && value !== undefined && value !== '')
    .map(Number);
  if (!values.length) return null;
  if (values.some(value => !Number.isFinite(value) || value < 0 || value > 20)) {
    throw new RangeError('Chaque note doit être comprise entre 0 et 20.');
  }
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10;
}

export function calculateAge(birthDate, referenceDate = new Date()) {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T12:00:00`);
  if (Number.isNaN(birth.getTime()) || birth > referenceDate) return null;
  let age = referenceDate.getFullYear() - birth.getFullYear();
  const monthDiff = referenceDate.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < birth.getDate())) age--;
  return age;
}

/** Catégorie indicative calculée sur l'année civile de la saison FFT (à valider avec le référentiel FFT annuel). */
export function calculateAgeCategory(birthDate, seasonYear = new Date().getFullYear()) {
  if (!birthDate) return '';
  const birthYear = Number(String(birthDate).slice(0, 4));
  if (!Number.isInteger(birthYear) || birthYear > seasonYear) return '';
  const age = seasonYear - birthYear;
  if (age <= 6) return '6 ans et moins';
  if (age <= 8) return '8 ans';
  if (age <= 10) return '10 ans';
  if (age <= 12) return '12 ans';
  if (age <= 14) return '14 ans';
  if (age <= 16) return '16 ans';
  if (age <= 18) return '18 ans';
  return 'Senior';
}

/**
 * Calcule les durées réellement réservables pour un coach, un horaire et un terrain.
 * La RPC PostgreSQL reste la validation finale et atomique.
 */
/**
 * Calcule les durées réellement réservables pour un coach, un horaire et un terrain.
 * La RPC PostgreSQL reste la validation finale et atomique.
 */
/**
 * Calcule les durées réellement réservables pour un coach, un horaire et un terrain.
 * Reproduit les règles de capacité du RPC PostgreSQL : 4 terrains, co-animation
 * dédupliquée, capacité inconnue bloquante, et conflits directs de terrain.
 */
/**
 * Calcule les durées réellement réservables pour un coach, un horaire et un terrain.
 * La capacité globale des 4 terrains provient du RPC sécurisé get_club_court_capacity,
 * qui agrège aussi les occupations des coachs non liés au joueur.
 */
/**
 * Calcule les durées réellement réservables pour un coach, un horaire et un terrain.
 * Le calcul reprend les règles du RPC de réservation : un coach ne peut pas se
 * chevaucher ; un autre coach bloque le terrain affecté ou tous les terrains
 * lorsque son occupation n'a pas de numéro de terrain.
 */
export function availableBookingDurations({
  coachId, date, time, court, weeklyAvailability = [], occupancy = [],
  unavailability = [], now = new Date(), minLeadMinutes = 30
}) {
  const match = String(time || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!coachId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !match) return [];
  const hour = Number(match[1]), minute = Number(match[2]), courtNumber = Number(court);
  if (![0, 30].includes(minute) || ![1, 2, 3, 4].includes(courtNumber)) return [];
  const [year, month, day] = date.split('-').map(Number);
  const localStart = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (localStart.getFullYear() !== year || localStart.getMonth() !== month - 1 || localStart.getDate() !== day) return [];
  if (localStart.getTime() < now.getTime() + minLeadMinutes * 60000) return [];
  const startMinute = hour * 60 + minute;
  const weekday = ((new Date(year, month - 1, day).getDay() + 6) % 7) + 1;
  const toMinutes = value => {
    const [h, m] = String(value || '00:00').slice(0, 5).split(':').map(Number);
    return h * 60 + (m || 0);
  };
  const coachRules = weeklyAvailability.filter(row =>
    row.coach_id === coachId && row.active !== false && Number(row.weekday) === weekday
    && startMinute >= toMinutes(row.start_time) && startMinute + 60 <= toMinutes(row.end_time)
    && (row.court_number == null || Number(row.court_number) === courtNumber)
  );
  if (!coachRules.length) return [];
  const isActive = status => !['cancelled','canceled','rejected','annulé','annulee'].includes(String(status || '').toLowerCase());
  const dayOccupancy = occupancy.filter(row =>
    row.session_date === date && isActive(row.status) && row.start_time && row.end_time && row.coach_id
  );
  return [60, 90, 120].filter(duration => {
    const endMinute = startMinute + duration;
    if (!coachRules.some(row => endMinute <= toMinutes(row.end_time))) return false;
    const candidateEnd = localStart.getTime() + duration * 60000;
    if (unavailability.some(row =>
      row.coach_id === coachId && row.starts_at && row.ends_at
      && new Date(row.starts_at).getTime() < candidateEnd
      && new Date(row.ends_at).getTime() > localStart.getTime()
    )) return false;
    const overlapping = dayOccupancy.filter(row =>
      toMinutes(row.start_time) < endMinute && toMinutes(row.end_time) > startMinute
    );
    if (overlapping.some(row => row.coach_id === coachId)) return false;
    if (overlapping.some(row =>
      row.coach_id !== coachId && (row.court_number == null || Number(row.court_number) === courtNumber)
    )) return false;
    return true;
  });
}

export function validateBooking({ date, time, duration, court, now = new Date() }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Choisis une date valide.');
  const [year, month, day] = date.split('-').map(Number);
  const parsedDate = new Date(year, month - 1, day);
  if (parsedDate.getFullYear() !== year || parsedDate.getMonth() !== month - 1 || parsedDate.getDate() !== day) throw new Error('Choisis une date valide.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) throw new Error('Choisis un horaire valide.');
  if (!time.endsWith(':00') && !time.endsWith(':30')) throw new Error('Les réservations commencent uniquement à l’heure pile ou à la demi-heure.');
  if (![60, 90, 120].includes(Number(duration))) throw new Error('Durée autorisée : 1 h, 1 h 30 ou 2 h.');
  if (![1, 2, 3, 4].includes(Number(court))) throw new Error('Choisis un court disponible.');
  const start = new Date(`${date}T${time}:00`);
  if (Number.isNaN(start.getTime()) || start.getTime() - now.getTime() < 30 * 60 * 1000) {
    throw new Error('La réservation doit être effectuée au moins 30 minutes avant le début du cours.');
  }
  return true;
}

export function canPlayerCancel(sessionStart, now = new Date()) {
  const start = new Date(sessionStart);
  return Number.isFinite(start.getTime()) && start.getTime() - now.getTime() >= 24 * 60 * 60 * 1000;
}


function bookingTimeToMinutes(value) {
  const match=String(value||'').slice(0,5).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match?Number(match[1])*60+Number(match[2]):null;
}
function bookingWallClockScalar(dateISO,minutes) {
  const [year,month,day]=String(dateISO||'').split('-').map(Number);
  return Date.UTC(year,month-1,day,Math.floor(minutes/60),minutes%60);
}
function bookingParisTimestampScalar(value) {
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return null;
  const parts=new Intl.DateTimeFormat('en-GB',{
    timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(date);
  const part=key=>Number(parts.find(item=>item.type===key)?.value);
  const year=part('year'),month=part('month'),day=part('day'),hour=part('hour'),minute=part('minute');
  if(![year,month,day,hour,minute].every(Number.isFinite))return null;
  return Date.UTC(year,month-1,day,hour,minute);
}
function bookingParisLocalDateTimeToEpoch(dateISO,minutes) {
  const targetWall=bookingWallClockScalar(dateISO,minutes);
  let guess=targetWall;
  for(let attempt=0;attempt<4;attempt+=1){
    const observedWall=bookingParisTimestampScalar(new Date(guess));
    if(observedWall===null)return null;
    const correction=targetWall-observedWall;
    if(correction===0)return guess;
    guess+=correction;
  }
  return null;
}

/** Annulation permise à exactement 24 heures réelles du début local Europe/Paris. */
export function canCancelBookingInParis(dateISO,time,now=new Date(),minimumHours=24) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(dateISO||'')))return false;
  const [year,month,day]=dateISO.split('-').map(Number);
  const date=new Date(Date.UTC(year,month-1,day,12));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return false;
  const start=bookingTimeToMinutes(time);
  if(start===null)return false;
  const sessionStart=bookingParisLocalDateTimeToEpoch(dateISO,start);
  const nowEpoch=new Date(now).getTime();
  if(sessionStart===null||!Number.isFinite(nowEpoch))return false;
  return sessionStart-nowEpoch>=Number(minimumHours)*60*60_000;
}

export function countDistinctValidations(rows) {
  const byCriterion = new Map();
  for (const row of rows || []) {
    if (row.criterion_type !== 'positive' || !row.criterion || !row.evaluation_id) continue;
    if (!byCriterion.has(row.criterion)) byCriterion.set(row.criterion, new Set());
    byCriterion.get(row.criterion).add(row.evaluation_id);
  }
  return [...byCriterion.entries()].filter(([, evaluations]) => evaluations.size >= 3)
    .map(([criterion, evaluations]) => ({ criterion, validationCount: evaluations.size }));
}

export function nextChallenge(rows, alreadyUnlocked = []) {
  const unlocked = new Set(alreadyUnlocked);
  const counts = new Map();
  const evaluationsByCriterion = new Map();
  for (const row of rows || []) {
    if (row.criterion_type !== 'improvement' || !row.criterion || !row.evaluation_id || unlocked.has(row.criterion)) continue;
    if (!evaluationsByCriterion.has(row.criterion)) evaluationsByCriterion.set(row.criterion, new Set());
    evaluationsByCriterion.get(row.criterion).add(row.evaluation_id);
  }
  for (const [criterion, evaluations] of evaluationsByCriterion) counts.set(criterion, evaluations.size);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
  return ranked.length ? { criterion: ranked[0][0], occurrences: ranked[0][1] } : null;
}

export function weekStart(date = new Date()) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

export function toLocalISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
