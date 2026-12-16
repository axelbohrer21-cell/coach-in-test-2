import { isPrivateLessonDateAllowed, isHolidayStageCourtBlocked } from './group-calendar.js';

const DEFAULT_DURATIONS = Object.freeze([60, 90, 120]);
const DEFAULT_COURTS = Object.freeze([1, 2, 3, 4]);
const ACTIVE_OCCUPANCY_STATUSES = new Set(['scheduled', 'pending', 'accepted', 'confirmed', 'completed']);

function isValidBookingTime(value) {
  return /^([01][0-9]|2[0-3]):(00|30)(?::00(?:[.]0+)?)?$/.test(String(value || ''));
}

function timeToMinutes(value) {
  const match = String(value || '').slice(0, 5).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function validISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isoWeekday(dateISO) {
  const [year, month, day] = dateISO.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return dayOfWeek === 0 ? 7 : dayOfWeek;
}

function wallClockScalar(dateISO, minutes) {
  const [year, month, day] = dateISO.split('-').map(Number);
  return Date.UTC(year, month - 1, day, Math.floor(minutes / 60), minutes % 60);
}

function parisTimestampScalar(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const part = key => Number(parts.find(item => item.type === key)?.value);
  const year = part('year'), month = part('month'), day = part('day');
  const hour = part('hour'), minute = part('minute');
  if (![year, month, day, hour, minute].every(Number.isFinite)) return null;
  return Date.UTC(year, month - 1, day, hour, minute);
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

/**
 * Calcule les durées et terrains réellement compatibles avec le planning chargé.
 * Une capacité partagée connue permet de tenir compte des collectifs non affectés à un terrain ;
 * une capacité absente ou inconnue bloque par sécurité. La validation PostgreSQL reste finale.
 */
export function getAvailableBookingOptions({
  coachId,
  date,
  time,
  weeklyAvailability = [],
  occupancy = [],
  playerBookings = [],
  playerSessions = [],
  unavailability = [],
  clubCourtCapacity = [],
  capacitySupported = false,
  courtNumbers = DEFAULT_COURTS,
  durationOptions = DEFAULT_DURATIONS,
  now = new Date(),
  minLeadMinutes = 30
} = {}) {
  const empty = { courts: [], durationsByCourt: {}, maxDurationByCourt: {} };
  const start = timeToMinutes(time);
  if (!coachId || !validISODate(date) || !isValidBookingTime(time) || start === null || start % 30 !== 0) return empty;
  if (!isPrivateLessonDateAllowed(date, { allowSchoolHolidays: true })) return empty;

  const weekday = isoWeekday(date);
  const rules = (weeklyAvailability || []).filter(rule =>
    rule.coach_id === coachId &&
    rule.active !== false &&
    Number(rule.weekday) === weekday
  );
  if (!rules.length) return empty;

  const slotStartScalar = wallClockScalar(date, start);
  if (!isBookingStartAllowedInParis(date, time, now, minLeadMinutes)) return empty;
  const parisAbsences = (unavailability || [])
    .filter(row => row.coach_id === coachId)
    .map(row => ({
      start: parisTimestampScalar(row.starts_at),
      end: parisTimestampScalar(row.ends_at)
    }));

  const capacityIsActive = capacitySupported || (clubCourtCapacity || []).length > 0;
  const activeOccupancy = (occupancy || []).filter(row =>
    row.session_date === date &&
    ACTIVE_OCCUPANCY_STATUSES.has(String(row.status || '').toLowerCase())
  );

  const activePlayerBookings = (playerBookings || []).filter(row =>
    row.session_date === date &&
    ['pending', 'accepted', 'confirmed'].includes(String(row.status || '').toLowerCase())
  );
  const activePlayerSessions = (playerSessions || []).filter(row =>
    row.session_date === date &&
    !['cancelled', 'canceled', 'annulé', 'annulee', 'annulée', 'completed', 'done', 'terminé', 'termine']
      .includes(String(row.status || '').toLowerCase())
  );

  const durationsByCourt = {};
  const maxDurationByCourt = {};

  for (const court of [...new Set(courtNumbers.map(Number))].filter(value => DEFAULT_COURTS.includes(value)).sort((a, b) => a - b)) {
    const courtRules = rules.filter(rule =>
      rule.court_number == null || Number(rule.court_number) === court
    );
    const durations = durationOptions
      .map(Number)
      .filter(duration => DEFAULT_DURATIONS.includes(duration))
      .filter(duration => {
        const end = start + duration;
        if (isHolidayStageCourtBlocked(date, time, duration, court)) return false;
        const withinAvailability = courtRules.some(rule => {
          const ruleStart = timeToMinutes(rule.start_time);
          const ruleEnd = timeToMinutes(rule.end_time);
          return ruleStart !== null && ruleEnd !== null && ruleStart <= start && ruleEnd >= end;
        });
        if (!withinAvailability) return false;

        const blockedByPlayerBooking = activePlayerBookings.some(row => {
          const appointmentStart = timeToMinutes(row.start_time);
          if (appointmentStart === null) return true;
          const appointmentEnd = appointmentStart + Number(row.duration_minutes || 60);
          return overlaps(start, end, appointmentStart, appointmentEnd);
        });
        if (blockedByPlayerBooking) return false;

        const blockedByPlayerSession = activePlayerSessions.some(row => {
          const appointmentStart = timeToMinutes(row.session_time || row.start_time);
          if (appointmentStart === null) return true;
          const appointmentEnd = appointmentStart + Number(row.duration_minutes || 60);
          return overlaps(start, end, appointmentStart, appointmentEnd);
        });
        if (blockedByPlayerSession) return false;

        const slotEndScalar = slotStartScalar + duration * 60_000;
        const blockedByCoachAbsence = parisAbsences.some(absence =>
          absence.start === null || absence.end === null ||
          overlaps(slotStartScalar, slotEndScalar, absence.start, absence.end)
        );
        if (blockedByCoachAbsence) return false;

        if (capacityIsActive) {
          for (let minute = start; minute < end; minute += 30) {
            const slotTime = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
            const capacity = (clubCourtCapacity || []).find(row =>
              row.session_date === date && String(row.slot_start || '').slice(0, 5) === slotTime
            );
            const capacityKnown=capacity&&(capacity.capacity_known===true||String(capacity.capacity_known).toLowerCase()==='true');
            if (!capacityKnown || Number(capacity.available_courts) <= 0) return false;
          }
        }

        const blockedByOccupancy = activeOccupancy.some(row => {
          const eventStart = timeToMinutes(row.start_time);
          const eventEnd = timeToMinutes(row.end_time);
          if (eventStart === null || eventEnd === null) return true;
          if (!overlaps(start, end, eventStart, eventEnd)) return false;
          // A coach's own group lesson blocks the coach, not just its assigned court.
          if (row.source_kind === 'group_session' && row.coach_id === coachId) return true;
          if (row.court_number != null) return Number(row.court_number) === court;
          if (capacityIsActive && row.source_kind === 'group_session' && row.coach_id !== coachId && row.court_count != null) return false;
          return true;
        });
        return !blockedByOccupancy;
      });

    if (durations.length) {
      durationsByCourt[court] = durations;
      maxDurationByCourt[court] = Math.max(...durations);
    }
  }

  return {
    courts: Object.keys(durationsByCourt).map(Number),
    durationsByCourt,
    maxDurationByCourt
  };
}

function parisLocalDateTimeToEpoch(dateISO, minutes) {
  const targetWall = wallClockScalar(dateISO, minutes);
  let guess = targetWall;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const observedWall = parisTimestampScalar(new Date(guess));
    if (observedWall === null) return null;
    const correction = targetWall - observedWall;
    if (correction === 0) return guess;
    guess += correction;
  }
  return null;
}


/** Checks the 30-minute lead time against real instants in the club timezone. */
export function isBookingStartAllowedInParis(date, time, now = new Date(), minLeadMinutes = 30) {
  if (!validISODate(date) || !isValidBookingTime(time)) return false;
  const start = timeToMinutes(time);
  const startEpoch = start === null ? null : parisLocalDateTimeToEpoch(date, start);
  const nowEpoch = new Date(now).getTime();
  return startEpoch !== null && Number.isFinite(nowEpoch)
    && startEpoch >= nowEpoch + Number(minLeadMinutes) * 60_000;
}

/** Cancellation is allowed at exactly 24 real hours before the Europe/Paris local start. */
export function canCancelBookingInParis(date, time, now = new Date(), minimumHours = 24) {
  const start = timeToMinutes(time);
  if (!validISODate(date) || start === null) return false;
  const sessionStart = parisLocalDateTimeToEpoch(date, start);
  const nowEpoch = new Date(now).getTime();
  if (sessionStart === null || !Number.isFinite(nowEpoch)) return false;
  return sessionStart - nowEpoch >= Number(minimumHours) * 60 * 60_000;
}
