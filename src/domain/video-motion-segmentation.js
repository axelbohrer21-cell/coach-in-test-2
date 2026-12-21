const MIN_VISIBILITY = 0.5;
const finite = value => typeof value === "number" && Number.isFinite(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function point(frame, index) {
  const value = frame?.landmarks?.[index];
  return value && (value.visibility ?? 0) >= MIN_VISIBILITY && finite(value.x) && finite(value.y) ? value : null;
}
function midpoint(a, b) { return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null; }
function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function smooth(values) {
  return values.map((value, index) => {
    const window = values.slice(Math.max(0, index - 1), Math.min(values.length, index + 2)).filter(finite);
    return window.length ? window.reduce((sum, item) => sum + item, 0) / window.length : null;
  });
}

/**
 * Segmentation temporelle prudente des phases à partir du mouvement 2D du bras.
 * Le pic reste un proxy cinématique : ce n'est ni la vitesse de raquette ni l'impact.
 */
export function segmentGesturePhases(frames, { handedness = "right" } = {}) {
  if (!Array.isArray(frames) || frames.length < 6) return {
    available: false, reason: "Pas assez d’images fiables pour segmenter le mouvement.", phases: [], impact_detection: "not_available"
  };
  const dominant = handedness === "left" ? "left" : "right";
  const wristIndex = dominant === "left" ? 15 : 16;
  const elbowIndex = dominant === "left" ? 13 : 14;
  const shoulderIndex = dominant === "left" ? 11 : 12;
  const samples = frames.map((frame, index) => {
    const wrist = point(frame, wristIndex), elbow = point(frame, elbowIndex), shoulder = point(frame, shoulderIndex);
    const hips = midpoint(point(frame, 23), point(frame, 24));
    const shoulders = midpoint(point(frame, 11), point(frame, 12));
    const timestamp = Number(frame?.timestamp);
    return { index, timestamp, wrist, elbow, shoulder, hips, shoulders };
  });
  const speeds = samples.map((sample, index) => {
    const previous = samples[index - 1];
    if (!sample.wrist || !previous?.wrist) return null;
    const dt = sample.timestamp - previous.timestamp;
    if (!(dt > 0) || dt > 0.35) return null;
    return Math.hypot(sample.wrist.x - previous.wrist.x, sample.wrist.y - previous.wrist.y) / dt;
  });
  const smoothed = smooth(speeds);
  const valid = smoothed.map((speed, index) => ({ speed, index })).filter(row => finite(row.speed));
  const minSamples = Math.max(4, Math.ceil(frames.length * 0.35));
  if (valid.length < minSamples) return {
    available: false, reason: "Poignet dominant insuffisamment visible ou cadence irrégulière pour segmenter le mouvement.", phases: [], impact_detection: "not_available"
  };
  const baseline = median(valid.map(row => row.speed));
  const peak = valid.reduce((best, row) => row.speed > best.speed ? row : best, valid[0]);
  const peakSpeed = peak.speed;
  const threshold = Math.max(baseline * 1.8, peakSpeed * 0.18, 0.035);
  const active = valid.filter(row => row.speed >= threshold);
  if (peakSpeed < 0.08 || active.length < 2) return {
    available: false, reason: "Aucun mouvement de bras suffisamment net n’a été isolé dans la séquence.", phases: [], impact_detection: "not_available"
  };
  const onsetIndex = active[0].index;
  const peakIndex = peak.index;
  let endIndex = Math.max(peakIndex, active[active.length - 1].index);
  const decayThreshold = Math.max(baseline * 1.35, peakSpeed * 0.32);
  let belowCount = 0;
  for (let index = peakIndex + 1; index < smoothed.length; index += 1) {
    if (finite(smoothed[index]) && smoothed[index] <= decayThreshold) belowCount += 1;
    else belowCount = 0;
    if (belowCount >= 2) { endIndex = index - 1; break; }
  }
  const timeAt = index => Number(samples[index].timestamp.toFixed(3));
  const firstTime = timeAt(0), lastTime = timeAt(samples.length - 1);
  const onsetTime = timeAt(onsetIndex), peakTime = timeAt(peakIndex), endTime = timeAt(Math.max(onsetIndex, endIndex));
  const validRatio = valid.length / Math.max(1, frames.length - 1);
  const confidence = validRatio >= 0.75 && active.length >= 4 ? "moyenne" : "faible";
  const phases = [];
  if (onsetIndex > 0) phases.push({
    id: "preparation", label: "Préparation présumée", start_seconds: firstTime, end_seconds: onsetTime,
    confidence: "faible", basis: "Avant le début du déplacement net du poignet dominant."
  });
  phases.push({
    id: "acceleration_proxy", label: "Mouvement vers la frappe", start_seconds: onsetTime, end_seconds: peakTime,
    confidence, basis: "Augmentation du déplacement 2D du poignet ; proxy et non mesure de la vitesse de raquette."
  });
  if (endIndex > peakIndex) phases.push({
    id: "deceleration_follow_through", label: "Décélération / accompagnement présumé", start_seconds: peakTime, end_seconds: endTime,
    confidence: "faible", basis: "Diminution du déplacement 2D du poignet après le pic."
  });
  if (endTime < lastTime) phases.push({
    id: "recovery", label: "Fin de geste / replacement présumé", start_seconds: endTime, end_seconds: lastTime,
    confidence: "faible", basis: "Période après le mouvement du bras ; le replacement n’est pas identifié avec certitude."
  });
  return {
    available: true, phases,
    peak_wrist_motion: { timestamp_seconds: peakTime, image_units_per_second: Number(peakSpeed.toFixed(4)), sample_count: valid.length },
    movement_window: { start_seconds: onsetTime, end_seconds: endTime },
    impact_detection: "not_detected",
    confidence,
    note: "Repères calculés à partir de la pose 2D et du déplacement du poignet. Aucun contact raquette-balle n’est détecté ; aucune vitesse de raquette ou événement biomécanique n’est certifié."
  };
}
