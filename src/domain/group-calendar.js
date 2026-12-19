export const COACH_B_GROUP_BLOCKS = Object.freeze([
  { key:'b-lun-adu-1800', audience:'adultes', weekday:1, start:'18:00', end:'19:30' },
  { key:'b-lun-adu-1930', audience:'adultes', weekday:1, start:'19:30', end:'21:00' },
  { key:'b-mar-adu-1215', audience:'adultes', weekday:2, start:'12:15', end:'13:45' },
  { key:'b-mar-enf-1730', audience:'enfants', weekday:2, start:'17:30', end:'19:00' },
  { key:'b-mar-adu-1900', audience:'adultes', weekday:2, start:'19:00', end:'20:30' },
  { key:'b-mer-enf-0930', audience:'enfants', weekday:3, start:'09:30', end:'11:00' },
  { key:'b-mer-enf-1100', audience:'enfants', weekday:3, start:'11:00', end:'12:30' },
  { key:'b-mer-enf-1330', audience:'enfants', weekday:3, start:'13:30', end:'15:00' },
  { key:'b-mer-enf-1500', audience:'enfants', weekday:3, start:'15:00', end:'16:30' },
  { key:'b-mer-enf-1630', audience:'enfants', weekday:3, start:'16:30', end:'18:00' },
  { key:'b-mer-adu-1800', audience:'adultes', weekday:3, start:'18:00', end:'19:30' },
  { key:'b-jeu-adu-1800', audience:'adultes', weekday:4, start:'18:00', end:'19:30' },
  { key:'b-sam-adu-0930', audience:'adultes', weekday:6, start:'09:30', end:'11:00' },
  { key:'b-sam-enf-1100', audience:'enfants', weekday:6, start:'11:00', end:'12:00' }
]);

// Affichage des compteurs uniquement pour le Coach A.
// Cette liste ne pilote ni le calendrier, ni les réservations, ni la génération des séances.
export const COACH_A_COUNTER_SLOTS = Object.freeze([
  { key:'a-lun-adu-1700', audience:'adultes', weekday:1, start:'17:00', end:'18:30', target:28, court_count:2 },
  { key:'a-lun-adu-1830', audience:'adultes', weekday:1, start:'18:30', end:'19:30', target:28, court_count:2 },
  { key:'a-lun-adu-1930', audience:'adultes', weekday:1, start:'19:30', end:'21:00', target:28, court_count:2 },
  { key:'a-mar-adu-1730', audience:'adultes', weekday:2, start:'17:30', end:'19:00', target:28, court_count:1 },
  { key:'a-mar-adu-1900', audience:'adultes', weekday:2, start:'19:00', end:'20:30', target:28, court_count:3 },
  { key:'a-mer-enf-0930', audience:'enfants', weekday:3, start:'09:30', end:'11:00', target:30, court_count:2 },
  { key:'a-mer-enf-1100', audience:'enfants', weekday:3, start:'11:00', end:'12:30', target:30, court_count:2 }, 
  { key:'a-mer-enf-1400', audience:'enfants', weekday:3, start:'14:00', end:'15:00', target:30, court_count:1 }, 
  { key:'a-mer-enf-1500', audience:'enfants', weekday:3, start:'15:00', end:'16:30', target:30, court_count:3 },
  { key:'a-mer-enf-1630', audience:'enfants', weekday:3, start:'16:30', end:'18:00', target:30, court_count:3 },
  { key:'a-mer-adu-1800', audience:'adultes', weekday:3, start:'18:00', end:'19:30', target:28, court_count:3 },
  { key:'a-mer-adu-1930', audience:'adultes', weekday:3, start:'19:30', end:'21:00', target:28, court_count:3 },
  { key:'a-jeu-adu-1730', audience:'adultes', weekday:4, start:'17:30', end:'19:00', target:28, court_count:2 },
  { key:'a-ven-adu-1730', audience:'adultes', weekday:5, start:'17:30', end:'18:30', target:28, court_count:2 },
  { key:'a-ven-adu-1830', audience:'adultes', weekday:5, start:'18:30', end:'20:00', target:28, court_count:2 }, 
  { key:'a-sam-enf-0930', audience:'enfants', weekday:6, start:'09:30', end:'11:00', target:30, court_count:1 }, 
  { key:'a-sam-enf-1100', audience:'enfants', weekday:6, start:'11:00', end:'12:30', target:30, court_count:2 }, 
  { key:'a-sam-enf-1300', audience:'enfants', weekday:6, start:'13:00', end:'14:30', target:30, court_count:2 }
]);

export const COACH_B_COUNTER_SLOTS = Object.freeze([
  { key:'b-lun-adu-1800', audience:'adultes', weekday:1, start:'18:00', end:'19:30', target:28, court_count:2 },
  { key:'b-lun-adu-1930', audience:'adultes', weekday:1, start:'19:30', end:'21:00', target:28, court_count:1 },
  { key:'b-mar-adu-1215', audience:'adultes', weekday:2, start:'12:15', end:'13:45', target:28, court_count:2 },
  { key:'b-mar-enf-1730', audience:'enfants', weekday:2, start:'17:30', end:'19:00', target:30, court_count:2 },
  { key:'b-mar-adu-1900', audience:'adultes', weekday:2, start:'19:00', end:'20:30', target:28, court_count:3 },
  { key:'b-mer-enf-0930', audience:'enfants', weekday:3, start:'09:30', end:'11:00', target:30, court_count:1 },
  { key:'b-mer-enf-1100', audience:'enfants', weekday:3, start:'11:00', end:'12:30', target:30, court_count:1 },
  { key:'b-mer-enf-1330', audience:'enfants', weekday:3, start:'13:30', end:'15:00', target:30, court_count:1 },
  { key:'b-mer-enf-1500', audience:'enfants', weekday:3, start:'15:00', end:'16:30', target:30, court_count:1 },
  { key:'b-mer-enf-1630', audience:'enfants', weekday:3, start:'16:30', end:'18:00', target:30, court_count:1 },
  { key:'b-mer-adu-1800', audience:'adultes', weekday:3, start:'18:00', end:'19:30', target:28, court_count:3 },
  { key:'b-jeu-adu-1800', audience:'adultes', weekday:4, start:'18:00', end:'19:30', target:28, court_count:1 },
  { key:'b-sam-adu-0930', audience:'adultes', weekday:6, start:'09:30', end:'11:00', target:28, court_count:2 },
  { key:'b-sam-enf-1100', audience:'enfants', weekday:6, start:'11:00', end:'12:00', target:30, court_count:1 }
]);

export const GROUP_SEASON = Object.freeze({
  start: '2026-09-14',
  end: '2027-06-20',
  zone: 'B',
  adultTarget: 28,
  childTarget: 30,
  weekdays: Object.freeze({ adultes: [1, 2, 3, 4, 5], enfants: [3, 6] }),
  // Planning collectif hebdomadaire confirmé par le coach.
  weeklySchedule: Object.freeze([
    { key:'adultes-lundi', audience:'adultes', weekday:1, start:'17:00', end:'21:00', courts:[1,2] },
    { key:'adultes-mardi', audience:'adultes', weekday:2, start:'17:30', end:'20:30', courts:[1,2,3] },
    { key:'enfants-mercredi', audience:'enfants', weekday:3, start:'09:30', end:'18:00', courts:[1,2,3] },
    { key:'adultes-mercredi', audience:'adultes', weekday:3, start:'18:00', end:'21:00', courts:[1,2,3] },
    { key:'adultes-jeudi', audience:'adultes', weekday:4, start:'17:30', end:'19:00', courts:[1,2] },
    { key:'adultes-vendredi', audience:'adultes', weekday:5, start:'17:30', end:'20:00', courts:[1,2] },
    { key:'enfants-samedi', audience:'enfants', weekday:6, start:'09:30', end:'14:30', courts:[1,2,3] }
  ]),
  holidayStage: Object.freeze({ start:'09:30', end:'16:30', courts:[1,2,3], weekdays:[1,2,3,4,5] }),
  // Fenêtres historiques utilisées par le contrôle des demandes de cours particuliers.
  availabilityWindows: Object.freeze({3:[['09:30','18:00']],6:[['09:30','14:30']]})
});

// Vacances scolaires Zone B (académie d'Aix-Marseille), calendriers officiels 2026-2027 et 2027-2028.
export const ZONE_B_HOLIDAYS_2026_2027 = Object.freeze([
  { start: '2026-10-17', end: '2026-11-01', label: 'Toussaint' },
  { start: '2026-12-19', end: '2027-01-03', label: 'Noël' },
  { start: '2027-02-20', end: '2027-03-07', label: 'Hiver' },
  { start: '2027-04-17', end: '2027-05-02', label: 'Printemps' }
]);
export const ZONE_B_HOLIDAYS_2027_2028 = Object.freeze([
  { start: '2027-10-23', end: '2027-11-07', label: 'Toussaint' },
  { start: '2027-12-18', end: '2028-01-02', label: 'Noël' },
  { start: '2028-02-05', end: '2028-02-20', label: 'Hiver' },
  { start: '2028-04-08', end: '2028-04-23', label: 'Printemps' }
]);
export const ZONE_B_HOLIDAYS = Object.freeze([...ZONE_B_HOLIDAYS_2026_2027,...ZONE_B_HOLIDAYS_2027_2028]);

// Samedis spéciaux de début de vacances demandés pour les cours enfants.
export const SPECIAL_VACATION_SATURDAYS = Object.freeze([
  '2026-10-17','2026-12-19','2027-02-20','2027-04-17',
  '2027-10-23','2027-12-18','2028-02-05','2028-04-08'
]);

// Jours fériés nationaux rencontrés pendant les saisons 2026-2028.
export const PUBLIC_HOLIDAYS_2026_2027 = Object.freeze([
  '2026-11-01', '2026-11-11', '2026-12-25', '2027-01-01',
  '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08', '2027-05-17'
]);
export const PUBLIC_HOLIDAYS_2027_2028 = Object.freeze([
  '2027-11-01', '2027-11-11', '2027-12-25', '2028-01-01',
  '2028-04-17', '2028-05-01', '2028-05-08', '2028-05-25', '2028-06-05'
]);
export const PUBLIC_HOLIDAYS = Object.freeze([...PUBLIC_HOLIDAYS_2026_2027,...PUBLIC_HOLIDAYS_2027_2028]);

// Les jours de pluie sont désormais gérés manuellement dans le calendrier annuel.
export const CANCELLED_GROUP_DATES = Object.freeze({});

const DAY_LABELS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
function parseISO(value) { const [y,m,d] = value.split('-').map(Number); return new Date(Date.UTC(y,m-1,d,12)); }
function isoUTC(date) { return date.toISOString().slice(0,10); }
function addDays(date, amount) { const copy = new Date(date); copy.setUTCDate(copy.getUTCDate()+amount); return copy; }
function firstSaturdayOfHoliday(period) {
  for (let date = parseISO(period.start); isoUTC(date) <= period.end; date = addDays(date, 1)) {
    if (date.getUTCDay() === 6) return isoUTC(date);
  }
  return null;
}

export function isSchoolHoliday(dateISO, holidays = ZONE_B_HOLIDAYS) {
  return holidays.some(period => dateISO >= period.start && dateISO <= period.end);
}
export function isPublicHoliday(dateISO, holidays = PUBLIC_HOLIDAYS) {
  return holidays.includes(dateISO);
}

export function isPrivateLessonDateAllowed(dateISO, options = {}) {
  const { holidays = ZONE_B_HOLIDAYS, publicHolidays = PUBLIC_HOLIDAYS, allowSchoolHolidays = false } = options;
  return parseISO(dateISO).getUTCDay() !== 0 && (allowSchoolHolidays || !isSchoolHoliday(dateISO, holidays)) && (!isPublicHoliday(dateISO, publicHolidays) || dateISO.slice(5) === '05-08');
}
/** A holiday stage occupies courts 1–3 on weekdays, 09:30–16:30. */
export function isHolidayStageCourtBlocked(dateISO, startTime, durationMinutes = 60, courtNumber) {
  const weekday = parseISO(dateISO).getUTCDay();
  if (!isSchoolHoliday(dateISO) || !GROUP_SEASON.holidayStage.weekdays.includes(weekday)) return false;
  if (![1, 2, 3].includes(Number(courtNumber))) return false;
  const [hours, minutes] = String(startTime || '').slice(0, 5).split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || !Number.isFinite(Number(durationMinutes))) return true;
  const start = hours * 60 + minutes;
  const end = start + Number(durationMinutes);
  return start < 16 * 60 + 30 && end > 9 * 60 + 30;
}

export function isWithinTeachingWindow(dateISO, startTime, endTime, audience = 'enfants', coachType = null) {
  // Les fenêtres horaires ne sont plus codées en dur par coach : chaque coach
  // gère librement ses cours collectifs dans l'amplitude du club (08 h–22 h).
  // Les jours autorisés, vacances Zone B et jours fériés restent contrôlés séparément.
  const toMinutes = value => {
    const match = String(value || '').slice(0,5).match(/^(\d{2}):(\d{2})$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
  };
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (start === null || end === null || end <= start || start < 8 * 60 || end > 22 * 60) return false;
  if (coachType === 'coach_b') {
    const weekday = parseISO(dateISO).getUTCDay();
    return COACH_B_GROUP_BLOCKS.some(row =>
      row.audience === audience && row.weekday === weekday
      && toMinutes(row.start) === start && toMinutes(row.end) === end
    );
  }
  return true;
}

function allowedWeekdays(audience, coachType = null) {
  if (coachType === 'coach_b') return audience === 'adultes' ? [1,2,3,4,6] : audience === 'enfants' ? [2,3,6] : [];
  return GROUP_SEASON.weekdays[audience] || [];
}

export function isTeachingDate(dateISO, audience, options = {}) {
  const { holidays = ZONE_B_HOLIDAYS, publicHolidays = PUBLIC_HOLIDAYS, coachType = null } = options;
  const day = parseISO(dateISO).getUTCDay();
  const weekdays = allowedWeekdays(audience, coachType);
  if (!weekdays.includes(day)) return false;
  // Le premier samedi de chaque période de vacances reste un cours collectif enfants.
  const firstHolidaySaturday = audience === 'enfants' && day === 6
    && holidays.some(period => firstSaturdayOfHoliday(period) === dateISO);
  if (isSchoolHoliday(dateISO, holidays) && !firstHolidaySaturday) return false;
  if (audience === 'adultes' && isPublicHoliday(dateISO, publicHolidays) && dateISO.slice(5) !== '05-08') return false;
  return true;
}

export function generateTeachingDates({ start = GROUP_SEASON.start, end = GROUP_SEASON.end, audience, weekday, holidays, publicHolidays, coachType = null } = {}) {
  if (!['adultes','enfants'].includes(audience)) throw new TypeError('Audience invalide.');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new RangeError('Jour de semaine invalide.');
  const allowed = allowedWeekdays(audience, coachType);
  if (!allowed.includes(weekday)) return [];
  const dates = [];
  for (let date = parseISO(start); isoUTC(date) <= end; date = addDays(date,1)) {
    const iso = isoUTC(date);
    if (parseISO(iso).getUTCDay() === weekday && isTeachingDate(iso,audience,{holidays,publicHolidays,coachType})) dates.push(iso);
  }
  return dates;
}


/**
 * Construit les occurrences visuelles des stages enfants pendant les vacances Zone B.
 * Ces occurrences sont calculées à l'affichage et ne créent pas de lignes en base.
 */
export function buildHolidayStageOccurrences({ holidays = ZONE_B_HOLIDAYS_2026_2027, startDate, endDate } = {}) {
  const stage = GROUP_SEASON.holidayStage;
  const occurrences = [];
  for (const period of holidays) {
    const firstDay = startDate && startDate > period.start ? startDate : period.start;
    const lastDay = endDate && endDate < period.end ? endDate : period.end;
    if (firstDay > lastDay) continue;
    for (let date = parseISO(firstDay); isoUTC(date) <= lastDay; date = addDays(date, 1)) {
      const dateISO = isoUTC(date);
      const weekday = date.getUTCDay();
      if (!stage.weekdays.includes(weekday)) continue;
      occurrences.push({
        id: `holiday-stage-${dateISO}`,
        session_date: dateISO,
        weekday,
        audience: 'enfants',
        title: `Stage enfants · ${period.label}`,
        start_time: stage.start,
        end_time: stage.end,
        courts: [...stage.courts],
        status: 'scheduled'
      });
    }
  }
  return occurrences;
}

export function buildDaySeriesOverview({ groupSessions = [], manualCancellations = [], now = '2026-09-14', coachId = null } = {}) {
  const sourceSessions = coachId
    ? groupSessions.filter(row => row.coach_id === coachId)
    : groupSessions;
  const legacyDefinitions = [
    { key:'adultes-lundi', audience:'adultes', weekday:1, target:GROUP_SEASON.adultTarget },
    { key:'adultes-mardi', audience:'adultes', weekday:2, target:GROUP_SEASON.adultTarget },
    { key:'adultes-mercredi', audience:'adultes', weekday:3, target:GROUP_SEASON.adultTarget },
    { key:'adultes-jeudi', audience:'adultes', weekday:4, target:GROUP_SEASON.adultTarget },
    { key:'adultes-vendredi', audience:'adultes', weekday:5, target:GROUP_SEASON.adultTarget },
    { key:'enfants-mercredi', audience:'enfants', weekday:3, target:GROUP_SEASON.childTarget },
    { key:'enfants-samedi', audience:'enfants', weekday:6, target:GROUP_SEASON.childTarget }
  ];
  const discovered = new Map();
  for (const session of sourceSessions) {
    // Les stages de vacances occupent le planning mais ne constituent pas une série hebdomadaire.
    if (String(session.title || '').toLowerCase().includes('stage')) continue;
    if (!['adultes','enfants'].includes(session.audience) || !session.session_date) continue;
    const weekday = parseISO(session.session_date).getUTCDay();
    if (!GROUP_SEASON.weekdays[session.audience]?.includes(weekday)) continue;
    const start = String(session.start_time || '00:00').slice(0,5);
    const end = String(session.end_time || '23:59').slice(0,5);
    if (end <= start) continue;
    const key = [session.audience, weekday, start, end].join('-');
    if (!discovered.has(key)) {
      discovered.set(key, {
        key,
        audience: session.audience,
        weekday,
        start_time: start,
        end_time: end,
        target: session.audience === 'adultes' ? GROUP_SEASON.adultTarget : GROUP_SEASON.childTarget
      });
    }
  }
  // Sans occurrences en base, conserver la vue générale historique (utile à l'initialisation).
  const definitions = discovered.size
    ? [...discovered.values()].sort((a,b) => a.weekday-b.weekday || a.start_time.localeCompare(b.start_time) || a.audience.localeCompare(b.audience))
    : legacyDefinitions;
  return definitions.map(def => {
    const matchingSessions = sourceSessions.filter(session =>
      !String(session.title || '').toLowerCase().includes('stage') &&
      session.audience === def.audience &&
      parseISO(session.session_date).getUTCDay() === def.weekday &&
      (!def.start_time || String(session.start_time || '00:00').slice(0,5) === def.start_time) &&
      (!def.end_time || String(session.end_time || '23:59').slice(0,5) === def.end_time)
    );
    const eligibleDates = generateTeachingDates({ audience:def.audience, weekday:def.weekday });
    const statusesByDate = new Map();
    for (const session of matchingSessions) {
      if (!statusesByDate.has(session.session_date)) statusesByDate.set(session.session_date, []);
      statusesByDate.get(session.session_date).push(String(session.status || '').toLowerCase());
    }
    const fullyCancelledDates = [...statusesByDate.entries()]
      .filter(([, statuses]) => statuses.length > 0 && statuses.every(status => status === 'cancelled'))
      .map(([date]) => date);
    const cancelledDates = new Set([
      ...fullyCancelledDates,
      ...manualCancellations.filter(row => row.audience === def.audience && Number(row.weekday) === def.weekday).map(row => row.session_date)
    ]);
    // Les dates passées comptent par défaut ; une date n'est comptée qu'une fois,
    // même lorsque plusieurs terrains sont enregistrés pour le même créneau.
    const pastDates = eligibleDates.filter(date => date < now);
    const completed = pastDates.filter(date => !cancelledDates.has(date)).length;
    const plannedDates = new Set(matchingSessions
      .filter(session => session.status === 'scheduled' && session.session_date >= now)
      .map(session => session.session_date));
    const planned = plannedDates.size;
    const pastUnrecorded = 0;
    const remaining = Math.max(0, def.target - completed);
    const catchUp = Math.max(0, def.target - completed - planned);
    const expectedByNow = Math.min(def.target, completed);
    const paceGap = Math.max(0, expectedByNow - completed);
    const timeLabel = def.start_time ? ` · ${def.start_time}–${def.end_time}` : '';
    return {
      ...def,
      label: `${def.audience === 'adultes' ? 'Adultes' : 'Enfants'} · ${DAY_LABELS[def.weekday]}${timeLabel}`,
      eligibleDates,
      availableDateCount: eligibleDates.length,
      availabilityGap: Math.max(0, def.target - eligibleDates.length),
      completed,
      planned,
      cancelled: cancelledDates.size,
      pastUnrecorded,
      expectedByNow,
      paceGap,
      remaining,
      catchUp,
      status: completed >= def.target ? 'target_reached' : eligibleDates.length < def.target ? 'availability_risk' : paceGap > 0 ? 'behind_schedule' : catchUp > 0 ? 'to_schedule' : 'on_track'
    };
  });
}
export function getWeekProgram(program, seasonStart = GROUP_SEASON.start, seasonEnd = GROUP_SEASON.end) {
  const teachingWeeks = [];
  const start = parseISO(seasonStart);
  for (let monday = start; isoUTC(monday) <= seasonEnd; monday = addDays(monday, 7)) {
    const hasCollectiveCourses = Array.from({length:6}, (_,index) => addDays(monday,index))
      .some(date => !isSchoolHoliday(isoUTC(date)) && date.getUTCDay() !== 0);
    if (hasCollectiveCourses) teachingWeeks.push(monday);
  }
  return (program?.weeks || []).map((week,index) => {
    const monday = teachingWeeks[index];
    if (!monday) return { ...week, startDate:null, endDate:null };
    const sunday = addDays(monday,6);
    return { ...week, startDate:isoUTC(monday), endDate:isoUTC(sunday) };
  });
}
