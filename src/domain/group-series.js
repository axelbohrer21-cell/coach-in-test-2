import { GROUP_SEASON, generateTeachingDates, isWithinTeachingWindow, SPECIAL_VACATION_SATURDAYS, buildDaySeriesOverview, isSchoolHoliday } from './group-calendar.js';

export function buildSeriesCounters(series, sessions, today = new Date().toISOString().slice(0,10), manualCancellations = [], coachType = null, includeArchived = false) {
  return (includeArchived ? series : series.filter(item => item.active !== false)).map(item => {
    const rows = sessions.filter(row => row.series_id === item.id);
    const target = Number(item.target_sessions || (item.audience === 'adultes' ? GROUP_SEASON.adultTarget : GROUP_SEASON.childTarget));
    const eligibleDates = generateTeachingDates({ start: item.season_start || GROUP_SEASON.start, end: item.season_end || GROUP_SEASON.end, audience: item.audience, weekday: Number(item.weekday), coachType });
    const cancelledDates = new Set([
      ...rows.filter(row => row.status === 'cancelled' && row.session_date).map(row => row.session_date),
      ...manualCancellations.filter(row => row.audience === item.audience && Number(row.weekday) === Number(item.weekday)).map(row => row.session_date)
    ]);
    // Une date passée compte comme effectuée par défaut ; seules les annulations enregistrées sont déduites.
    const completed = eligibleDates.filter(date => date < today && !cancelledDates.has(date)).length;
    const planned = rows.filter(row => row.status === 'scheduled' && row.session_date >= today).length;
    const cancelled = cancelledDates.size;
    const pastUnrecorded = 0;
    const expectedByNow = Math.min(target, completed);
    const paceGap = Math.max(0, expectedByNow - completed);
    return { ...item, completed, planned, pastUnrecorded, cancelled, target, eligibleDates, expectedByNow, paceGap, remaining: Math.max(0,target-completed), toSchedule: Math.max(0,target-completed-planned), reached: completed >= target };
  });
}

export function buildSeriesOccurrences(series, { start = GROUP_SEASON.start, end = GROUP_SEASON.end, coachType = null } = {}) {
  if (series?.active === false) return [];
  if (!series?.id || !series?.audience || !Number.isInteger(Number(series.weekday))) throw new TypeError('Créneau annuel incomplet.');
  if (!['adultes', 'enfants'].includes(series.audience)) throw new TypeError('Public du créneau invalide.');
  const allowed = coachType === 'coach_b'
    ? (series.audience === 'adultes' ? [1,2,3,4,6] : [2,3,6])
    : GROUP_SEASON.weekdays[series.audience];
  if (!allowed.includes(Number(series.weekday))) throw new TypeError('Jour incompatible avec le public du créneau.');
  if (!series.start_time || !series.end_time || series.end_time <= series.start_time) throw new TypeError('Horaires du créneau invalides.');
  if (!Number.isInteger(Number(series.court_count)) || Number(series.court_count) < 1 || Number(series.court_count) > 4) throw new TypeError('Le nombre de terrains utilisés doit être compris entre 1 et 4.');
  const dates = generateTeachingDates({ start: series.season_start || start, end: series.season_end || end, audience: series.audience, weekday: Number(series.weekday), coachType });
  if (dates.some(date => !isWithinTeachingWindow(date, series.start_time, series.end_time, series.audience, coachType))) throw new RangeError(series.audience === 'adultes' ? 'Les cours adultes doivent respecter les horaires du planning collectif confirmé.' : 'Les cours enfants doivent respecter les horaires du mercredi (9 h 30–18 h) ou du samedi (9 h 30–14 h 30).');
  return dates.map(session_date => ({
    coach_id: series.coach_id, series_id: series.id, title: series.title,
    theme: series.theme || '', session_date, start_time: series.start_time,
    end_time: series.end_time, court_number: null, court_count: Number(series.court_count),
    audience: series.audience, status: 'scheduled'
  }));
}


const timeKey = value => String(value || '').slice(0,5);

function generateCounterTeachingDates(audience, weekday, { start = GROUP_SEASON.start, end = GROUP_SEASON.end, coachType = null } = {}) {
  // Les compteurs enfants du Coach A peuvent porter sur des jours hors mercredi/samedi.
  if (audience === 'enfants' && ![3,6].includes(Number(weekday)) && coachType !== 'coach_b') {
    const dates = [];
    const [startYear,startMonth,startDay] = start.split('-').map(Number);
    const [endYear,endMonth,endDay] = end.split('-').map(Number);
    const date = new Date(Date.UTC(startYear,startMonth-1,startDay,12));
    const last = Date.UTC(endYear,endMonth-1,endDay,12);
    while (date.getTime() <= last) {
      const iso = date.toISOString().slice(0,10);
      if (date.getUTCDay() === Number(weekday) && !isSchoolHoliday(iso)) dates.push(iso);
      date.setUTCDate(date.getUTCDate()+1);
    }
    return dates;
  }
  return generateTeachingDates({ start, end, audience, weekday:Number(weekday), coachType });
}

/** Vérifie la capacité réelle du club sur chaque demi-heure d'une séance collective. */
export function hasGroupCourtCapacity(occurrence, capacityRows = [], courtCount = 1) {
  const toMinutes = value => {
    const match = String(value || '').slice(0, 5).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  };
  const start = toMinutes(occurrence?.start_time);
  const end = toMinutes(occurrence?.end_time);
  const required = Number(courtCount);
  if (!occurrence?.session_date || start === null || end === null || end <= start
    || !Number.isInteger(required) || required < 1 || required > 4) return false;
  for (let minute = start; minute < end; minute += 30) {
    const slot = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
    const row = (capacityRows || []).find(item =>
      item.session_date === occurrence.session_date && String(item.slot_start || '').slice(0, 5) === slot
    );
    const known = row?.capacity_known === true || String(row?.capacity_known ?? '').toLowerCase() === 'true' || row?.capacity_known === 1 || row?.capacity_known === '1';
    if (!row || !known) return false;
    const available = Number(row.available_courts);
    if (!Number.isFinite(available) || available < required) return false;
  }
  return true;
}

export function normalizeGroupCourseTitle(value = '') {
  return String(value || 'Cours collectif')
    .replace(/\s*[·–-]\s*Terrain\s*\d+\s*$/i, '')
    .trim() || 'Cours collectif';
}

/** Compte les terrains sans transformer les lignes d'affectation en cours supplémentaires. */
export function aggregateCourtCount(rows = []) {
  if (!rows.length) return null;
  const numberedCourts = new Set(rows.map(row => Number(row.court_number)).filter(value => Number.isInteger(value) && value >= 1 && value <= 4));
  if (numberedCourts.size) return numberedCourts.size;
  const counts = rows.map(row => row.court_count === null || row.court_count === undefined || row.court_count === '' ? null : Number(row.court_count));
  if (counts.some(value => value !== null && Number.isFinite(value) && value > 1)) {
    return Math.max(...counts.filter(value => value !== null && Number.isFinite(value) && value > 0));
  }
  if (counts.every(value => value !== null && Number.isFinite(value) && value > 0)) return counts.reduce((sum,value)=>sum+value,0);
  return null;
}

/** Regroupe les lignes d'un même cours collectif (notamment les anciennes lignes par terrain). */
export function aggregateGroupSessions(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    const title = normalizeGroupCourseTitle(row.title);
    const key = [
      row.coach_id || '',
      row.session_date || '',
      timeKey(row.start_time),
      timeKey(row.end_time),
      row.audience || '',
      title
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map(items => {
    const statuses = items.map(row => String(row.status || 'scheduled').toLowerCase());
    const allCancelled = statuses.every(value => ['cancelled','canceled','annulé','annulee','annulée'].includes(value));
    const allCompleted = statuses.every(value => ['completed','done','effectué','effectue'].includes(value));
    const first = items[0];
    return {
      ...first,
      title: normalizeGroupCourseTitle(first.title),
      status: allCancelled ? 'cancelled' : allCompleted ? 'completed' : 'scheduled',
      court_count: aggregateCourtCount(items),
      grouped_row_count: items.length,
      series_ids: [...new Set(items.map(row => row.series_id).filter(Boolean))]
    };
  }).sort((a,b) => String(a.session_date||'').localeCompare(String(b.session_date||'')) || timeKey(a.start_time).localeCompare(timeKey(b.start_time)));
}

/** Résumé hebdomadaire par jour, avec un compteur par bloc horaire et public. */
export function buildDailyGroupCourseSummary({
  groupSessions = [],
  groupSeries = [],
  manualCancellations = [],
  now = new Date().toISOString().slice(0,10),
  coachId = null,
  counterSlots = null,
  coachType = null,
  counterPreferences = null,
  includeArchived = false
} = {}) {
  const sessions = coachId ? groupSessions.filter(row => row.coach_id === coachId) : groupSessions;
  const scopedSeries = coachId ? groupSeries.filter(row => row.coach_id === coachId) : groupSeries;
  const series = includeArchived ? scopedSeries : scopedSeries.filter(row => row.active !== false);
  const activeSeries = series.filter(row => row.active !== false);
  // Pour une nouvelle saison, chaque compteur est déduit des séries créées pour
  // cette saison. Les créneaux historiques codés en dur ne sont jamais reconduits.
  const derivedGroups = new Map();
  for (const item of series) {
    const key = [item.audience,Number(item.weekday),timeKey(item.start_time),timeKey(item.end_time)].join('|');
    if (!derivedGroups.has(key)) derivedGroups.set(key,[]);
    derivedGroups.get(key).push(item);
  }
  const derivedCounterSlots = [...derivedGroups.entries()].map(([key,rows]) => ({
    key,
    audience:rows[0].audience,
    weekday:Number(rows[0].weekday),
    start:timeKey(rows[0].start_time),
    end:timeKey(rows[0].end_time),
    target:Math.max(...rows.map(row=>Number(row.target_sessions)|| (rows[0].audience==='adultes'?GROUP_SEASON.adultTarget:GROUP_SEASON.childTarget))),
    season_start:rows[0].season_start||GROUP_SEASON.start,
    season_end:rows[0].season_end||GROUP_SEASON.end,
    court_count:aggregateCourtCount(rows.filter(row=>row.active!==false)),
    counterFromSeries:true
  }));
  const configuredCounterSlots = Array.isArray(counterSlots) ? counterSlots : [];
  const uncoveredSeriesSlots = derivedCounterSlots.filter(slot => !configuredCounterSlots.some(base =>
    base.audience === slot.audience && Number(base.weekday) === Number(slot.weekday)
    && timeKey(base.start) === timeKey(slot.start) && timeKey(base.end) === timeKey(slot.end)
  ));
  const effectiveCounterSlots = [...configuredCounterSlots,...uncoveredSeriesSlots].map(slot => ({
    ...slot,
    season_start: counterPreferences?.counter_start || slot.season_start || GROUP_SEASON.start,
    season_end: counterPreferences?.counter_end || slot.season_end || GROUP_SEASON.end,
    target: slot.audience === 'enfants'
      ? Number(counterPreferences?.children_goal ?? slot.target ?? GROUP_SEASON.childTarget)
      : Number(counterPreferences?.adult_goal ?? slot.target ?? GROUP_SEASON.adultTarget)
  }));
  // Les séries annuelles servent aussi à découvrir les compteurs même si leurs dates
  // n'ont pas encore toutes été générées dans group_sessions.
  const existingSeriesDates = new Set(sessions
    .filter(row=>row.series_id&&row.session_date)
    .map(row=>String(row.series_id)+'|'+String(row.session_date)));
  const seriesOccurrences = activeSeries.flatMap(item => {
    try {
      return buildSeriesOccurrences(item,{coachType}).filter(row=>!existingSeriesDates.has(String(row.series_id)+'|'+String(row.session_date)));
    } catch { return []; }
  });

  // Vue de suivi indépendante du planning : les créneaux fournis sont uniquement des compteurs.
  if (effectiveCounterSlots.length) {
    const counterSessions = [...sessions,...seriesOccurrences];
    const courses = effectiveCounterSlots.map(slot => {
      const weekday = Number(slot.weekday);
      const matchingSessions = counterSessions.filter(item => {
        if (String(item.title || '').toLowerCase().includes('stage') || item.audience !== slot.audience || !item.session_date) return false;
        const sessionWeekday = item.weekday != null && item.weekday !== ''
          ? Number(item.weekday)
          : new Date(String(item.session_date)+'T00:00:00Z').getUTCDay();
        if (sessionWeekday !== weekday) return false;
        const sessionStart = timeKey(item.start_time);
        const sessionEnd = timeKey(item.end_time);
        const slotStart = timeKey(slot.start);
        const slotEnd = timeKey(slot.end);
        if (!sessionStart || !sessionEnd || !slotStart || !slotEnd) return false;
        const exactSlot = sessionStart === slotStart && sessionEnd === slotEnd;
        // Les anciens cours passés restent rattachés aux compteurs qu'ils recouvrent.
        // Toutes les séances à venir doivent correspondre exactement au créneau.
        const legacyPastOverlap = item.session_date < now && sessionStart < slotEnd && sessionEnd > slotStart;
        return exactSlot || legacyPastOverlap;
      });
      const statusesByDate = new Map();
      for (const item of matchingSessions) {
        if (!statusesByDate.has(item.session_date)) statusesByDate.set(item.session_date,[]);
        statusesByDate.get(item.session_date).push(String(item.status || 'scheduled').toLowerCase());
      }
      const baseEligibleDates = generateCounterTeachingDates(slot.audience,weekday,{
        start:slot.season_start || GROUP_SEASON.start,
        end:slot.season_end || GROUP_SEASON.end,
        coachType
      });
      const includedDates = Array.isArray(counterPreferences?.counter_include_dates) ? counterPreferences.counter_include_dates : [];
      const excludedDates = new Set(Array.isArray(counterPreferences?.counter_exclude_dates) ? counterPreferences.counter_exclude_dates : []);
      const eligibleDates = [...new Set([
        ...baseEligibleDates,
        ...includedDates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(String(date)) && new Date(String(date)+'T12:00:00Z').getUTCDay() === weekday)
      ])].filter(date => date >= slot.season_start && date <= slot.season_end && !excludedDates.has(date)).sort();
      const eligibleSet = new Set(eligibleDates);
      const fullyCancelledDates = [...statusesByDate.entries()]
        .filter(([,statuses]) => statuses.length && statuses.every(status => ['cancelled','canceled','annulé','annulee','annulée'].includes(status)))
        .map(([date]) => date);
      const cancelledDates = new Set([
        ...fullyCancelledDates,
        ...manualCancellations
          .filter(item => item.audience === slot.audience && Number(item.weekday) === weekday)
          .map(item => item.session_date)
      ].filter(date => eligibleSet.has(date)));
      const target = Number(slot.target || (slot.audience === 'adultes' ? GROUP_SEASON.adultTarget : GROUP_SEASON.childTarget));
      const completed = eligibleDates.filter(date => date < now && !cancelledDates.has(date)).length;
      const planned = eligibleDates.filter(date => date >= now && !cancelledDates.has(date)).length;
      const remaining = Math.max(0,target-completed);
      const matchingSeries = activeSeries.filter(item => item.audience === slot.audience && Number(item.weekday) === weekday
        && timeKey(item.start_time) === timeKey(slot.start) && timeKey(item.end_time) === timeKey(slot.end));
      const hasArchivedOnlySeries = matchingSeries.length === 0 && series.some(item =>
        item.active === false && item.audience === slot.audience && Number(item.weekday) === weekday
        && timeKey(item.start_time) === timeKey(slot.start) && timeKey(item.end_time) === timeKey(slot.end)
      );
      const sessionDatesByDate = new Map();
      for (const item of matchingSessions) {
        if (!sessionDatesByDate.has(item.session_date)) sessionDatesByDate.set(item.session_date,[]);
        sessionDatesByDate.get(item.session_date).push(item);
      }
      const sessionCourtCounts = [...sessionDatesByDate.values()]
        .map(items=>aggregateCourtCount(items.filter(item=>!['cancelled','canceled','annulé','annulee','annulée'].includes(String(item.status||'').toLowerCase()))))
        .filter(value=>value!==null);
      const courtCount = aggregateCourtCount(matchingSeries)
        ?? (sessionCourtCounts.length ? Math.max(...sessionCourtCounts) : (Number(slot.court_count)>0 ? Number(slot.court_count) : null));
      return {
        ...slot,
        title: slot.counterFromSeries
          ? normalizeGroupCourseTitle(matchingSeries[0]?.title || (slot.audience === 'adultes' ? 'Collectif adultes' : 'Collectif enfants'))
          : (slot.audience === 'adultes' ? 'Collectif adultes' : 'Collectif enfants'),
        start_time: slot.start,
        end_time: slot.end,
        target,
        eligibleDates,
        availableDateCount: eligibleDates.length,
        availabilityGap: Math.max(0,target-eligibleDates.length),
        completed,
        planned,
        cancelled: cancelledDates.size,
        pastUnrecorded: 0,
        expectedByNow: Math.min(target,completed),
        paceGap: 0,
        remaining,
        toSchedule: hasArchivedOnlySeries ? 0 : Math.max(0,target-completed-planned),
        court_count: courtCount,
        counterOnly: true,
        series_ids: matchingSeries.map(item=>item.id).filter(Boolean),
        status: completed >= target ? 'target_reached' : eligibleDates.length < target ? 'availability_risk' : 'on_track'
      };
    });
    return [1,2,3,4,5,6].map(weekday => {
      const dayCourses = courses.filter(row => Number(row.weekday) === weekday).sort((a,b) => timeKey(a.start_time || a.start).localeCompare(timeKey(b.start_time || b.start)) || timeKey(a.end_time || a.end).localeCompare(timeKey(b.end_time || b.end)));
      return {
        weekday,
        courses: dayCourses,
        courseCount: dayCourses.length,
        target: dayCourses.reduce((sum,row)=>sum+row.target,0),
        completed: dayCourses.reduce((sum,row)=>sum+row.completed,0),
        remaining: dayCourses.reduce((sum,row)=>sum+row.remaining,0),
        planned: dayCourses.reduce((sum,row)=>sum+row.planned,0),
        cancelled: dayCourses.reduce((sum,row)=>sum+Number(row.cancelled||0),0)
      };
    }).filter(day => day.courses.length);
  }

  if (!sessions.length && !series.length && !effectiveCounterSlots.length && now > GROUP_SEASON.end) return [];

  const overview = buildDaySeriesOverview({
    groupSessions:[...sessions,...seriesOccurrences],
    manualCancellations,
    now,
    coachId:null
  });
  const courses = overview.map(row => {
    const matchesSeries = item =>
      item.audience === row.audience &&
      Number(item.weekday) === Number(row.weekday) &&
      timeKey(item.start_time) === timeKey(row.start_time) &&
      timeKey(item.end_time) === timeKey(row.end_time);
    const matchesSession = item =>
      item.audience === row.audience &&
      (item.weekday == null ? new Date(String(item.session_date)+'T00:00:00Z').getUTCDay() : Number(item.weekday)) === Number(row.weekday) &&
      timeKey(item.start_time) === timeKey(row.start_time) &&
      timeKey(item.end_time) === timeKey(row.end_time);
    const matchingSeries = series.filter(matchesSeries);
    const matchingSessions = sessions.filter(matchesSession);
    const sessionDates = new Map();
    for (const item of matchingSessions) {
      if (!item.session_date) continue;
      if (!sessionDates.has(item.session_date)) sessionDates.set(item.session_date, []);
      sessionDates.get(item.session_date).push(item);
    }
    const sessionCourtCounts = [...sessionDates.values()]
      .map(items=>aggregateCourtCount(items.filter(item=>!['cancelled','canceled','annulé','annulee','annulée'].includes(String(item.status||'').toLowerCase()))))
      .filter(value => value !== null);
    const courtCount = aggregateCourtCount(matchingSeries) ?? (sessionCourtCounts.length ? Math.max(...sessionCourtCounts) : null);
    const targetValues = matchingSeries.map(item => Number(item.target_sessions)).filter(value => Number.isFinite(value) && value > 0);
    const target = targetValues.length ? Math.max(...targetValues) : Number(row.target);
    const completed = Math.min(target, Number(row.completed || 0));
    const planned = Number(row.planned || 0);
    return {
      ...row,
      title: normalizeGroupCourseTitle(matchingSeries[0]?.title || row.label),
      target,
      completed,
      remaining: Math.max(0,target-completed),
      planned,
      toSchedule: Math.max(0,target-completed-planned),
      court_count: courtCount,
      series_ids: matchingSeries.map(item=>item.id).filter(Boolean)
    };
  });
  return [1,2,3,4,5,6].map(weekday => {
    const dayCourses = courses.filter(row => Number(row.weekday) === weekday).sort((a,b) => timeKey(a.start_time || a.start).localeCompare(timeKey(b.start_time || b.start)) || timeKey(a.end_time || a.end).localeCompare(timeKey(b.end_time || b.end)));
    return {
      weekday,
      courses: dayCourses,
      courseCount: dayCourses.length,
      target: dayCourses.reduce((sum,row)=>sum+row.target,0),
      completed: dayCourses.reduce((sum,row)=>sum+row.completed,0),
      remaining: dayCourses.reduce((sum,row)=>sum+row.remaining,0),
      planned: dayCourses.reduce((sum,row)=>sum+row.planned,0),
      cancelled: dayCourses.reduce((sum,row)=>sum+Number(row.cancelled||0),0)
    };
  }).filter(day => day.courses.length);
}
