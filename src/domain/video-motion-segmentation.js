const MIN_VISIBILITY = 0.5;
const finite = value => typeof value === "number" && Number.isFinite(value);

function point(frame, index) {
  const value = frame?.landmarks?.[index];
  return value && (value.visibility ?? 0) >= MIN_VISIBILITY && finite(value.x) && finite(value.y) ? value : null;
}
function midpoint(a, b) { return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null; }
function distance(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null; }
function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function mean(values) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null; }
function smooth(values) {
  return values.map((value, index) => {
    // Never fill a missing velocity sample: it may represent an occlusion or identity gap.
    if (!finite(value)) return null;
    const neighbors = [values[index - 1], value, values[index + 1]].filter(finite);
    return neighbors.length ? mean(neighbors) : null;
  });
}
function jointAngle(a, b, c) {
  if (!a || !b || !c) return null;
  const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y;
  const denominator = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return denominator > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / denominator))) * 180 / Math.PI : null;
}
function sampleMotion(previous, current, dt, scale) {
  if (!(dt > 0) || dt > 0.35) return null;
  const signals = [];
  const add = (a, b, weight) => {
    const d = distance(a, b);
    if (finite(d)) signals.push({ value: d / Math.max(scale, 0.035) / dt, weight });
  };
  add(previous.wrist, current.wrist, 0.5);
  add(previous.elbow, current.elbow, 0.2);
  add(previous.shoulders, current.shoulders, 0.15);
  add(previous.hips, current.hips, 0.1);
  if (finite(previous.kneeFlexion) && finite(current.kneeFlexion)) {
    signals.push({ value: Math.abs(current.kneeFlexion - previous.kneeFlexion) / 90 / dt, weight: 0.05 });
  }
  const totalWeight = signals.reduce((sum, item) => sum + item.weight, 0);
  return totalWeight >= 0.35 ? signals.reduce((sum, item) => sum + item.value * item.weight, 0) / totalWeight : null;
}

export function detectApparentHorizontalDirectionChanges(samples, bodyScale) {
  if (!Array.isArray(samples) || !finite(bodyScale) || !(bodyScale > 0)) return [];
  const horizontal = samples.map((sample, index) => {
    if (!index || !sample.hips || !samples[index - 1].hips) return null;
    const dt = sample.timestamp - samples[index - 1].timestamp;
    if (!(dt > 0) || dt > 0.35) return null;
    return (sample.hips.x - samples[index - 1].hips.x) / bodyScale;
  });
  const directionChanges = [];
  let previousDirection = 0, lastChangeTime = -Infinity;
  for (let index = 0; index < horizontal.length; index += 1) {
    const value = horizontal[index];
    if (!finite(value) || Math.abs(value) < 0.08) continue;
    const direction = Math.sign(value);
    if (previousDirection && direction !== previousDirection &&
        samples[index].timestamp - lastChangeTime >= 0.12) {
      directionChanges.push({
        timestamp_seconds: Number(samples[index].timestamp.toFixed(3)),
        direction: direction > 0 ? "vers la droite dans l’image" : "vers la gauche dans l’image",
        basis: "Inversion du déplacement horizontal apparent du centre du bassin entre deux images suivies.",
        confidence: "faible"
      });
      lastChangeTime = samples[index].timestamp;
    }
    previousDirection = direction;
  }
  return directionChanges;
}

/**
 * Segmentation prudente à partir d'un profil cinématique 2D multi-articulations.
 * Les phases sont des repères de revue, jamais des preuves d'impact ni des mesures 3D.
 */
export function segmentGesturePhases(frames, { handedness = "right" } = {}) {
  const observedFrames = Array.isArray(frames) ? frames.map((frame, sourceIndex) => ({ frame, sourceIndex })).filter(item => item.frame?.tracking_status === 'tracked' && Number.isFinite(Number(item.frame?.timestamp))) : [];
  // Analyze only the longest uninterrupted tracked run. Combining separate runs could
  // create a gesture phase that never existed continuously in the observed video.
  let trackedFrames = [];
  let currentRun = [];
  for (const item of observedFrames) {
    if (currentRun.length && item.sourceIndex !== currentRun[currentRun.length - 1].sourceIndex + 1) {
      if (currentRun.length > trackedFrames.length) trackedFrames = currentRun;
      currentRun = [];
    }
    currentRun.push(item);
  }
  if (currentRun.length > trackedFrames.length) trackedFrames = currentRun;
  if (trackedFrames.length < 8) return {
    available: false, reason: "Pas assez d’images fiables pour segmenter le mouvement.", phases: [],
    impact_detection: "not_detected", method: "multi_joint_2d_motion"
  };
  const dominant = handedness === "left" ? "left" : "right";
  const wristIndex = dominant === "left" ? 15 : 16;
  const elbowIndex = dominant === "left" ? 13 : 14;
  const samples = trackedFrames.map(({ frame, sourceIndex }, index) => {
    const leftShoulder = point(frame, 11), rightShoulder = point(frame, 12);
    const leftHip = point(frame, 23), rightHip = point(frame, 24);
    const leftKnee = point(frame, 25), rightKnee = point(frame, 26);
    const leftAnkle = point(frame, 27), rightAnkle = point(frame, 28);
    const kneeAngles = [
      jointAngle(leftHip, leftKnee, leftAnkle),
      jointAngle(rightHip, rightKnee, rightAnkle)
    ].filter(finite);
    return {
      index,
      sourceIndex,
      timestamp: Number(frame?.timestamp),
      wrist: point(frame, wristIndex),
      elbow: point(frame, elbowIndex),
      shoulders: midpoint(leftShoulder, rightShoulder),
      hips: midpoint(leftHip, rightHip),
      kneeFlexion: kneeAngles.length ? 180 - mean(kneeAngles) : null,
      visibility: [point(frame, wristIndex), point(frame, elbowIndex), midpoint(leftShoulder, rightShoulder), midpoint(leftHip, rightHip)].filter(Boolean).length / 4
    };
  });
  const scaleValues = samples.map(sample => distance(sample.shoulders, sample.hips)).filter(value => finite(value) && value > 0.025);
  const bodyScale = median(scaleValues);
  if (!(bodyScale > 0)) return {
    available: false, reason: "Échelle corporelle insuffisante : épaules et bassin doivent être visibles.",
    phases: [], impact_detection: "not_detected", method: "multi_joint_2d_motion"
  };
  const speeds = samples.map((sample, index) => {
    if (!index) return null;
    const previous = samples[index - 1];
    // A non-tracked source frame breaks temporal continuity even if the endpoints are close in time.
    if (sample.sourceIndex !== previous.sourceIndex + 1) return null;
    return sampleMotion(previous, sample, sample.timestamp - previous.timestamp, bodyScale);
  });
  const smoothed = smooth(speeds);
  const valid = smoothed.map((speed, index) => ({ speed, index })).filter(row => finite(row.speed));
  const minSamples = Math.max(4, Math.ceil((trackedFrames.length - 1) * 0.35));
  if (valid.length < minSamples) return {
    available: false,
    reason: "Visibilité des articulations ou cadence insuffisante pour isoler les phases sans extrapolation.",
    phases: [], impact_detection: "not_detected", method: "multi_joint_2d_motion",
    diagnostics: { valid_motion_samples: valid.length, required_motion_samples: minSamples }
  };
  const baseline = median(valid.map(row => row.speed));
  const peak = valid.reduce((best, row) => row.speed > best.speed ? row : best, valid[0]);
  const peakSpeed = peak.speed;
  const threshold = Math.max(baseline * 1.6, peakSpeed * 0.18, 0.12);
  const active = valid.filter(row => row.speed >= threshold);
  if (peakSpeed < 0.2 || active.length < 2) return {
    available: false, reason: "Aucun mouvement articulaire suffisamment net n’a été isolé.",
    phases: [], impact_detection: "not_detected", method: "multi_joint_2d_motion"
  };
  let onsetIndex = active[0].index;
  const peakIndex = peak.index;
  if (onsetIndex >= peakIndex) onsetIndex = Math.max(1, peakIndex - 1);
  let endIndex = Math.max(peakIndex, active[active.length - 1].index);
  const decayThreshold = Math.max(baseline * 1.3, peakSpeed * 0.3);
  let belowCount = 0;
  for (let index = peakIndex + 1; index < smoothed.length; index += 1) {
    if (finite(smoothed[index]) && smoothed[index] <= decayThreshold) belowCount += 1;
    else belowCount = 0;
    if (belowCount >= 2) { endIndex = index - 1; break; }
  }
  const timeAt = index => Number(samples[index].timestamp.toFixed(3));
  const firstTime = timeAt(0), lastTime = timeAt(samples.length - 1);
  const onsetTime = timeAt(onsetIndex), peakTime = timeAt(peakIndex), endTime = timeAt(Math.max(onsetIndex, endIndex));
  // Repère les inversions horizontales du centre du bassin comme indices
  // 2D de changement de direction. Ce signal n'est pas une mesure de vitesse.
  const directionChanges = detectApparentHorizontalDirectionChanges(samples, bodyScale);
  const visibilityRatio = mean(samples.map(sample => sample.visibility));
  const validRatio = valid.length / Math.max(1, trackedFrames.length - 1);
  const confidence = validRatio >= 0.8 && visibilityRatio >= 0.8 && active.length >= 4 ? "moyenne" : "faible";
  const phases = [];
  if (onsetIndex > 0) phases.push({
    id: "preparation", label: "Préparation présumée", start_seconds: firstTime, end_seconds: onsetTime,
    confidence: "faible", basis: "Avant le début du mouvement articulaire combiné."
  });
  phases.push({
    id: "acceleration_proxy", label: "Mouvement vers la frappe", start_seconds: onsetTime, end_seconds: peakTime,
    confidence, basis: "Hausse du profil combiné poignet-coude-tronc-appuis ; proxy 2D et non vitesse de raquette."
  });
  if (endIndex > peakIndex) phases.push({
    id: "deceleration_follow_through", label: "Décélération / accompagnement présumé",
    start_seconds: peakTime, end_seconds: endTime, confidence: "faible",
    basis: "Baisse du mouvement articulaire combiné après son pic."
  });
  if (endTime < lastTime) phases.push({
    id: "recovery", label: "Fin de geste / replacement présumé",
    start_seconds: endTime, end_seconds: lastTime, confidence: "faible",
    basis: "Période suivant le mouvement détecté ; replacement non certifié."
  });
  return {
    available: true, phases,
    method: "multi_joint_2d_motion",
    motion_peak: {
      timestamp_seconds: peakTime,
      normalized_body_lengths_per_second: Number(peakSpeed.toFixed(4)),
      sample_count: valid.length,
      components: ["poignet dominant", "coude dominant", "centre des épaules", "centre du bassin", "flexion des genoux"]
    },
    movement_window: { start_seconds: onsetTime, end_seconds: endTime },
    impact_detection: "not_detected",
    direction_changes_2d: directionChanges,
    confidence,
    diagnostics: {
      valid_motion_samples: valid.length,
      visibility_ratio: Number(visibilityRatio.toFixed(3)),
      baseline_motion: Number(baseline.toFixed(4)),
      peak_motion: Number(peakSpeed.toFixed(4)),
      active_samples: active.length,
      body_scale_image_ratio: Number(bodyScale.toFixed(4))
    },
    note: "Les phases sont des repères pédagogiques issus de la pose 2D multi-articulations. Aucun contact raquette-balle n’est détecté ; aucune vitesse de raquette ni aucun événement biomécanique n’est certifié."
  };
}
