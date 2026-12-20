const mean = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : 0;
const round = value => Number(value.toFixed(3));

function validateIntervals(items, durationMs) {
  return (items || []).filter(item =>
    Number.isFinite(item.start_ms) && Number.isFinite(item.end_ms) &&
    item.start_ms >= 0 && item.end_ms <= durationMs && item.end_ms > item.start_ms
  );
}

/** Compare phase intervals using temporal intersection-over-union (tIoU). */
export function intervalIoU(a, b) {
  const intersection = Math.max(0, Math.min(a.end_ms,b.end_ms)-Math.max(a.start_ms,b.start_ms));
  const union = Math.max(a.end_ms,b.end_ms)-Math.min(a.start_ms,b.start_ms);
  return union > 0 ? intersection/union : 0;
}

/** Greedy one-to-one matching, sorted by highest tIoU, for a documented threshold. */
export function matchPhaseIntervals(reference, predicted, threshold = 0.5) {
  const pairs = [];
  reference.forEach((truth, ri) => predicted.forEach((guess, pi) => {
    if (truth.phase_id && guess.phase_id && truth.phase_id !== guess.phase_id) return;
    const score = intervalIoU(truth, guess);
    if (score >= threshold) pairs.push({ri,pi,score});
  }));
  pairs.sort((a,b)=>b.score-a.score);
  const usedR = new Set(), usedP = new Set(), matches = [];
  for (const pair of pairs) {
    if (usedR.has(pair.ri) || usedP.has(pair.pi)) continue;
    usedR.add(pair.ri); usedP.add(pair.pi); matches.push(pair);
  }
  return { matches, falseNegatives: reference.length-usedR.size, falsePositives: predicted.length-usedP.size };
}

function classificationMetrics(tp, fp, fn) {
  const precision = tp+fp ? tp/(tp+fp) : 0;
  const recall = tp+fn ? tp/(tp+fn) : 0;
  return {precision:round(precision),recall:round(recall),f1:round(precision+recall ? 2*precision*recall/(precision+recall) : 0),tp,fp,fn};
}

/**
 * Benchmark an automatic result against a coach annotation.
 * Only coach-confirmed gesture labels are included in gesture accuracy.
 * Missing predictions count as false negatives; unknown predictions as false positives.
 */
export function evaluateVideoAnalysis(reference, prediction, { phaseIoUThreshold = 0.5, eventToleranceMs = 150 } = {}) {
  const duration = reference?.clip?.duration_ms;
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Référence invalide : durée de clip manquante.");
  const refPhases = validateIntervals(reference.phases,duration);
  const predPhases = validateIntervals(prediction?.phases,duration);
  const phaseMatch = matchPhaseIntervals(refPhases,predPhases,phaseIoUThreshold);
  const phaseScores = classificationMetrics(phaseMatch.matches.length,phaseMatch.falsePositives,phaseMatch.falseNegatives);

  const gestureConfirmed = reference?.gesture?.coach_confirmed === true && reference?.gesture?.gesture_id && reference.gesture.gesture_id !== "unknown";
  const gestureEvaluated = Boolean(gestureConfirmed);
  const predictedGesture = prediction?.gesture_id || "unknown";
  const gestureCorrect = gestureEvaluated && predictedGesture === reference.gesture.gesture_id;

  const refEvents = (reference.events || []).filter(e => e.status === "confirmed" && Number.isFinite(e.timestamp_ms));
  const predEvents = (prediction?.events || []).filter(e => Number.isFinite(e.timestamp_ms));
  const usedPredictedEvents = new Set();
  const eventResults = refEvents.map(event => {
    const candidates = predEvents.map((p,index)=>({p,index,error:Math.abs(p.timestamp_ms-event.timestamp_ms)})).filter(item=>item.p.event_id===event.event_id && !usedPredictedEvents.has(item.index)).sort((a,b)=>a.error-b.error);
    const best = candidates[0];
    if (best) usedPredictedEvents.add(best.index);
    return {event_id:event.event_id, reference_ms:event.timestamp_ms, predicted_ms:best?.p.timestamp_ms ?? null, absolute_error_ms:best?.error ?? null, within_tolerance:Boolean(best && best.error<=eventToleranceMs)};
  });
  const errors = eventResults.filter(e=>e.absolute_error_ms!==null).map(e=>e.absolute_error_ms);
  const eventsWithinTolerance = eventResults.filter(e=>e.within_tolerance).length;
  return {
    gesture:{evaluated:gestureEvaluated,correct:gestureCorrect,reference:gestureEvaluated?reference.gesture.gesture_id:null,predicted:predictedGesture},
    phases:{...phaseScores,threshold_tIoU:phaseIoUThreshold,mean_tIoU:round(mean(phaseMatch.matches.map(m=>m.score)))},
    events:{confirmed_reference_count:refEvents.length,matched_count:errors.length,within_tolerance:eventsWithinTolerance,tolerance_ms:eventToleranceMs,mean_absolute_error_ms:errors.length?round(mean(errors)):null,details:eventResults},
    disclaimer:"Résultat valable uniquement pour les annotations de référence fournies. Ne constitue pas une mesure de performance globale sans corpus représentatif."
  };
}

export function aggregateVideoBenchmarks(results) {
  const evaluatedGestures = results.filter(r=>r.gesture.evaluated);
  const gestureCorrect = evaluatedGestures.filter(r=>r.gesture.correct).length;
  const phase = results.map(r=>r.phases);
  const eventErrors = results.flatMap(r=>r.events.details).filter(e=>e.absolute_error_ms!==null).map(e=>e.absolute_error_ms);
  return {
    clips_evaluated:results.length,
    gesture:{evaluated:evaluatedGestures.length,accuracy:evaluatedGestures.length?round(gestureCorrect/evaluatedGestures.length):null,correct:gestureCorrect},
    phases:{precision:round(mean(phase.map(p=>p.precision))),recall:round(mean(phase.map(p=>p.recall))),f1:round(mean(phase.map(p=>p.f1)))},
    events:{matched:eventErrors.length,mean_absolute_error_ms:eventErrors.length?round(mean(eventErrors)):null},
    disclaimer:"Agrégat descriptif du corpus fourni ; ne pas généraliser à d'autres joueurs, gestes ou angles de caméra."
  };
}
