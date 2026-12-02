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
  const activeStatuses = new Set(['pending', 'accepted', 'confirmed', 'scheduled', 'completed']);
  const dayOccupancy = occupancy.filter(row =>
    row.session_date === date && activeStatuses.has(String(row.status || '').toLowerCase())
    && row.start_time && row.end_time && row.coach_id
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
      row.coach_id !== coachId && row.court_number != null
      && Number(row.court_number) === courtNumber
    )) return false;

    const checkpoints = new Set([startMinute]);
    for (const row of overlapping) {
      const rowStart = toMinutes(row.start_time), rowEnd = toMinutes(row.end_time);
      if (rowStart > startMinute && rowStart < endMinute) checkpoints.add(rowStart);
      if (rowEnd > startMinute && rowEnd < endMinute) checkpoints.add(rowEnd);
    }
    for (const point of checkpoints) {
      const active = dayOccupancy.filter(row =>
        toMinutes(row.start_time) <= point && toMinutes(row.end_time) > point
      );
      const activities = new Map();
      for (const row of active) {
        const sharedId = row.source_kind === 'group_session' ? row.shared_activity_id : null;
        const activityKey = row.source_kind === 'group_session'
          ? (sharedId ? 'shared:' + sharedId : 'group:' + row.id)
          : 'private:' + row.id;
        if (!activities.has(activityKey)) activities.set(activityKey, { shared: Boolean(sharedId), coaches: new Map() });
        const activity = activities.get(activityKey);
        const coachKey = row.source_kind === 'group_session' ? row.coach_id : 'private:' + row.id;
        if (!activity.coaches.has(coachKey)) activity.coaches.set(coachKey, { unknown: false, courts: 0 });
        const coach = activity.coaches.get(coachKey);
        if (row.court_count == null) coach.unknown = true;
        else coach.courts += Number(row.court_count);
      }
      let occupiedCourts = 0;
      for (const activity of activities.values()) {
        const coaches = [...activity.coaches.values()];
        if (coaches.some(coach => coach.unknown)) occupiedCourts += 4;
        else {
          const perCoach = coaches.map(coach => coach.courts);
          occupiedCourts += activity.shared ? Math.max(0, ...perCoach) : perCoach.reduce((sum, value) => sum + value, 0);
        }
      }
      if (occupiedCourts + 1 > 4) return false;
    }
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
