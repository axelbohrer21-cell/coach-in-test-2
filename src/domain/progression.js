/** Moteur de progression tennis — fonctions pures, sans dépendance navigateur/Supabase. */
/** Date d'observation commune aux bilans d'une même journée. */
export function observationDateKey(row = {}) {
  const value = row.observation_date || row.evaluated_at || row.created_at || row.session_date || '';
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

/** Regroupe les bilans par journée et renvoie les journées les plus récentes. */
export function selectRecentObservationDays(evaluations = [], limit = 3) {
  const byDay = new Map();
  for (const evaluation of evaluations) {
    const date = observationDateKey(evaluation);
    if (!date) continue;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push(evaluation);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, Math.max(0, Number(limit) || 0))
    .map(([date, rows]) => ({ date, rows }));
}

/** Moyenne les notes d'un secteur par journée pour éviter de surpondérer les bilans multiples. */
export function aggregateDailyScores(evaluations = [], scoreKey = 'score') {
  const byDay = new Map();
  for (const evaluation of evaluations) {
    const date = observationDateKey(evaluation);
    const value = Number(evaluation?.[scoreKey]);
    if (!date || evaluation?.[scoreKey] === null || evaluation?.[scoreKey] === undefined || evaluation?.[scoreKey] === '' || !Number.isFinite(value) || value < 0 || value > 20) continue;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push(value);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, values]) => ({
      date,
      value: values.reduce((sum, item) => sum + item, 0) / values.length,
      reportCount: values.length
    }));
}

function observationIdentity(row) {
  return observationDateKey(row) || row.evaluation_id || null;
}

export function groupCriteria(catalog = []) {
  const themes = new Map();
  for (const item of catalog) {
    const key = item.main_theme || 'Autres';
    if (!themes.has(key)) themes.set(key, new Map());
    const subs = themes.get(key);
    const sub = item.subtheme || '';
    if (!subs.has(sub)) subs.set(sub, []);
    subs.get(sub).push(item);
  }
  return [...themes.entries()].map(([theme, subs]) => ({
    theme,
    subthemes: [...subs.entries()].map(([subtheme, criteria]) => ({
      subtheme,
      positive: criteria.filter(x => x.criterion_type === 'positive').sort((a,b) => a.criterion.localeCompare(b.criterion, 'fr')),
      improvement: criteria.filter(x => x.criterion_type === 'improvement').sort((a,b) => a.criterion.localeCompare(b.criterion, 'fr'))
    }))
  }));
}

export function hasEvaluationContent(scores = {}, selected = []) {
  const hasScore = ['technical_score','tactical_score','physical_score','mental_score'].some(key => scores[key] !== null && scores[key] !== undefined && scores[key] !== '');
  return hasScore || selected.length > 0;
}

export function validateEvaluationCriteria(selected = []) {
  const ids = new Set();
  for (const row of selected) {
    if (!row.criterion_id || !['positive','improvement'].includes(row.criterion_type)) throw new Error('Un critère sélectionné est incomplet.');
    if (ids.has(row.criterion_id)) throw new Error('Un même critère ne peut être sélectionné deux fois dans un bilan.');
    ids.add(row.criterion_id);
    if (row.measured_value !== null && row.measured_value !== undefined && row.measured_value !== '' && !Number.isFinite(Number(row.measured_value))) throw new Error('La mesure doit être numérique.');
  }
  return true;
}

export function newlyUnlockedAchievements(rows = [], alreadyUnlockedIds = []) {
  const unlocked = new Set(alreadyUnlockedIds);
  const sessionsByCriterion = new Map();
  for (const row of rows) {
    if (row.criterion_type !== 'positive' || !row.criterion_id || !row.evaluation_id || unlocked.has(row.criterion_id)) continue;
    if (!sessionsByCriterion.has(row.criterion_id)) sessionsByCriterion.set(row.criterion_id, new Set());
    sessionsByCriterion.get(row.criterion_id).add(observationIdentity(row));
  }
  return [...sessionsByCriterion.entries()]
    .filter(([, evaluations]) => evaluations.size >= 3)
    .map(([criterion_id, evaluations]) => ({ criterion_id, validation_count: evaluations.size }));
}

export function recommendChallenge(rows = [], alreadyUnlockedIds = []) {
  const unlocked = new Set(alreadyUnlockedIds);
  const counts = new Map();
  for (const row of rows) {
    if (row.criterion_type !== 'improvement' || !row.criterion_id || !row.evaluation_id || unlocked.has(row.criterion_id)) continue;
    if (!counts.has(row.criterion_id)) counts.set(row.criterion_id, { criterion_id: row.criterion_id, criterion: row.criterion, evaluations: new Set() });
    counts.get(row.criterion_id).evaluations.add(observationIdentity(row));
  }
  return [...counts.values()].map(x => ({ criterion_id: x.criterion_id, criterion: x.criterion, occurrences: x.evaluations.size }))
    .sort((a,b) => b.occurrences-a.occurrences || a.criterion.localeCompare(b.criterion, 'fr'))[0] || null;
}

/**
 * Classe les besoins récurrents en tenant compte aussi du secteur réellement faible.
 * Une difficulté doit être observée sur au moins deux journées distinctes.
 */
export function rankChallengeCandidates(history = [], observationDays = []) {
  const scoreKeys = {
    technique: 'technical_score',
    tactique: 'tactical_score',
    physique: 'physical_score',
    mental: 'mental_score'
  };
  const normalize = value => String(value || '').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const scoresBySector = {};
  for (const [sector, key] of Object.entries(scoreKeys)) {
    // Une journée pèse autant qu'une autre, même si plusieurs bilans ont été saisis ce jour-là.
    const dailyValues = observationDays.map(day => {
      const values = (day.rows || []).map(row => row[key])
        .filter(value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)))
        .map(Number);
      return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    }).filter(value => value !== null);
    scoresBySector[sector] = dailyValues.length ? dailyValues.reduce((sum, value) => sum + value, 0) / dailyValues.length : null;
  }
  const candidates = new Map();
  for (const row of history) {
    if (row.criterion_type !== 'improvement' || !row.criterion_id || !row.observation_date) continue;
    if (!candidates.has(row.criterion_id)) candidates.set(row.criterion_id, {
      criterion_id: row.criterion_id, criterion: row.criterion || 'Point à travailler',
      main_theme: row.main_theme || '', subtheme: row.subtheme || '',
      days: new Set(), measuredDays: new Set(), latestDate: ''
    });
    const item = candidates.get(row.criterion_id);
    item.days.add(row.observation_date);
    if (row.measured_value !== null && row.measured_value !== undefined && row.measured_value !== '') item.measuredDays.add(row.observation_date);
    if (row.observation_date > item.latestDate) item.latestDate = row.observation_date;
  }
  return [...candidates.values()].map(item => {
    const theme = normalize(item.main_theme);
    const sector = ['technique','coup droit','revers','service','retour','volee'].some(term => theme.includes(term))
      ? 'technique'
      : Object.keys(scoreKeys).find(key => theme.includes(key)) || null;
    const sectorScore = sector ? scoresBySector[sector] : null;
    return {
      ...item, occurrences: item.days.size, measuredOccurrences: item.measuredDays.size,
      sectorScore, confidence: item.days.size >= 2 ? 'confirmé' : 'à confirmer'
    };
  }).filter(item => item.occurrences >= 2)
    .sort((a, b) => {
      const recurrence = b.occurrences - a.occurrences;
      if (recurrence) return recurrence;
      if (a.sectorScore !== null && b.sectorScore !== null && a.sectorScore !== b.sectorScore) return a.sectorScore - b.sectorScore;
      if (a.sectorScore === null && b.sectorScore !== null) return 1;
      if (b.sectorScore === null && a.sectorScore !== null) return -1;
      return b.measuredOccurrences - a.measuredOccurrences
        || b.latestDate.localeCompare(a.latestDate)
        || a.criterion.localeCompare(b.criterion, 'fr');
    });
}

export function challengeEvaluationResult({ measuredValue, targetValue, operator = 'gte' }) {
  if (measuredValue === null || measuredValue === undefined || measuredValue === '' || targetValue === null || targetValue === undefined) return false;
  const measured = Number(measuredValue), target = Number(targetValue);
  if (!Number.isFinite(measured) || !Number.isFinite(target)) return false;
  if (operator === 'lte') return measured <= target;
  if (operator === 'eq') return measured === target;
  return measured >= target;
}

/** Retourne null lorsqu'un défi manuel ne dispose pas d'une mesure exploitable. */
export function evaluateManualChallenge(selectedRows = [], challenge = {}) {
  const match = selectedRows.find(row =>
    row.criterion_id === challenge.criterion_id && row.criterion_type === 'improvement'
  );
  if (!match || match.measured_value === null || match.measured_value === undefined || match.measured_value === '') return null;
  return {
    currentValue: match.measured_value,
    success: challengeEvaluationResult({
      measuredValue: match.measured_value,
      targetValue: challenge.target_value,
      operator: challenge.comparison_operator || 'gte'
    })
  };
}


export function radarPoints(scores, size = 220) {
  const axes = [
    ['Technique', scores?.technical_score], ['Tactique', scores?.tactical_score],
    ['Physique', scores?.physical_score], ['Mental', scores?.mental_score]
  ];
  const center = size / 2, radius = size * .36;
  const angle = i => -Math.PI/2 + i * Math.PI/2;
  const points = axes.map(([, value], i) => {
    const r = value === null || value === undefined || value === '' ? 0 : Math.max(0, Math.min(20, Number(value))) / 20 * radius;
    return [center + Math.cos(angle(i))*r, center + Math.sin(angle(i))*r];
  });
  return { axes, polygon: points.map(p => p.join(',')).join(' '), center, radius };
}
