const MIN_VISIBILITY = 0.55;
const finite = value => typeof value === "number" && Number.isFinite(value);
const clamp01 = value => Math.max(0, Math.min(1, value));
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const range = values => values.length ? Math.max(...values) - Math.min(...values) : 0;
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
function point(frame, index) {
  const value = frame?.landmarks?.[index];
  return value && (value.visibility ?? 0) >= MIN_VISIBILITY && finite(value.x) && finite(value.y) ? value : null;
}
function distance(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null; }
function angle(a, b, c) {
  if (!a || !b || !c) return null;
  const u = [a.x - b.x, a.y - b.y], v = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...u) * Math.hypot(...v);
  return d > 0 ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / d))) * 180 / Math.PI : null;
}
function smooth(values) {
  return values.map((value, index) => {
    const window = values.slice(Math.max(0, index - 1), Math.min(values.length, index + 2)).filter(finite);
    return window.length ? mean(window) : null;
  });
}

/**
 * Reconnaissance conservatrice de la famille de geste depuis les repères 2D.
 * Le modèle ne force jamais coup droit/revers ou volée sans éléments discriminants.
 * Les scores sont des indices heuristiques, pas des probabilités validées.
 */
export function detectTennisGesture(frames, { handedness = "right" } = {}) {
  if (!Array.isArray(frames) || frames.length < 8) {
    return { status: "insufficient_data", gesture: null, gesture_family: null, confidence: 0, candidates: [], reason: "Il faut au moins 8 images de pose pour étudier la séquence." };
  }
  const dominant = handedness === "left" ? "left" : "right";
  const wristId = dominant === "left" ? 15 : 16;
  const elbowId = dominant === "left" ? 13 : 14;
  const shoulderId = dominant === "left" ? 11 : 12;
  const otherWristId = dominant === "left" ? 16 : 15;
  const rows = frames.map((frame, index) => {
    const wrist = point(frame, wristId), elbow = point(frame, elbowId), shoulder = point(frame, shoulderId);
    const otherWrist = point(frame, otherWristId);
    const leftShoulder = point(frame, 11), rightShoulder = point(frame, 12);
    const leftHip = point(frame, 23), rightHip = point(frame, 24);
    const shoulderCenter = leftShoulder && rightShoulder ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftShoulder.y + rightShoulder.y) / 2 } : null;
    const hipCenter = leftHip && rightHip ? { x: (leftHip.x + rightHip.x) / 2, y: (leftHip.y + rightHip.y) / 2 } : null;
    const kneeLeft = angle(leftHip, point(frame, 25), point(frame, 27));
    const kneeRight = angle(rightHip, point(frame, 26), point(frame, 28));
    return {
      index, timestamp: Number(frame.timestamp), wrist, elbow, shoulder, otherWrist,
      wristAboveShoulder: wrist && shoulder ? shoulder.y - wrist.y : null,
      otherWristAboveShoulder: otherWrist && shoulderCenter ? shoulderCenter.y - otherWrist.y : null,
      wristToShoulder: distance(wrist, shoulder),
      wristRelativeX: wrist && shoulderCenter ? wrist.x - shoulderCenter.x : null,
      wristRelativeY: wrist && shoulderCenter ? wrist.y - shoulderCenter.y : null,
      elbowAngle: angle(shoulder, elbow, wrist),
      shoulderWidth: distance(leftShoulder, rightShoulder),
      shoulderCenter, hipCenter,
      kneeFlexion: [kneeLeft, kneeRight].filter(finite).length ? 180 - mean([kneeLeft, kneeRight].filter(finite)) : null,
    };
  });
  const usable = rows.filter(row => finite(row.wristAboveShoulder) && finite(row.wristToShoulder) && finite(row.elbowAngle) && finite(row.timestamp));
  const required = Math.max(8, Math.ceil(frames.length * 0.55));
  if (usable.length < required) {
    return { status: "insufficient_visibility", gesture: null, gesture_family: null, confidence: 0, candidates: [], reason: "Le bras dominant ou le tronc est trop souvent masqué. Refilmer avec le joueur entier visible." };
  }
  const times = usable.slice(1).map((row, i) => row.timestamp - usable[i].timestamp);
  if (times.some(dt => !(dt > 0) || dt > 0.5)) {
    return { status: "insufficient_timing", gesture: null, gesture_family: null, confidence: 0, candidates: [], reason: "La cadence des images est trop irrégulière pour reconnaître correctement le mouvement." };
  }

  const wristSpeed = rows.map((row, index) => {
    const previous = rows[index - 1];
    if (!row.wrist || !previous?.wrist) return null;
    const dt = row.timestamp - previous.timestamp;
    return dt > 0 && dt <= 0.5 ? Math.hypot(row.wrist.x - previous.wrist.x, row.wrist.y - previous.wrist.y) / dt : null;
  });
  const speeds = smooth(wristSpeed).filter(finite);
  const peakSpeed = speeds.length ? Math.max(...speeds) : 0;
  const medianSpeed = median(speeds) || 0;
  const wristMotion = range(usable.map(row => row.wristRelativeX).filter(finite)) + range(usable.map(row => row.wristRelativeY).filter(finite));
  const lateralRange = range(usable.map(row => row.wristRelativeX).filter(finite));
  const verticalRange = range(usable.map(row => row.wristRelativeY).filter(finite));
  const overheadRatio = usable.filter(row => row.wristAboveShoulder > 0.015).length / usable.length;
  const clearlyOverheadRatio = usable.filter(row => row.wristAboveShoulder > 0.08).length / usable.length;
  const elbowExtensionRatio = usable.filter(row => row.elbowAngle >= 115).length / usable.length;
  const nonDominantRaisedRatio = usable.filter(row => finite(row.otherWristAboveShoulder) && row.otherWristAboveShoulder > 0.015).length / usable.length;
  const kneeValues = usable.map(row => row.kneeFlexion).filter(finite);
  const kneeRange = range(kneeValues);
  const shoulderWidths = usable.map(row => row.shoulderWidth).filter(finite);
  const bodyScale = median(shoulderWidths) || 0.12;
  const lateralNorm = lateralRange / Math.max(0.06, bodyScale);
  const verticalNorm = verticalRange / Math.max(0.06, bodyScale);

  const overheadScore = clamp01(
    overheadRatio * 0.34 + clearlyOverheadRatio * 0.28 +
    elbowExtensionRatio * 0.14 + Math.min(1, verticalNorm / 1.8) * 0.12 +
    Math.min(1, peakSpeed / 1.2) * 0.12
  );
  const tossScore = clamp01(nonDominantRaisedRatio * 0.58 + Math.min(1, kneeRange / 28) * 0.18 + Math.min(1, verticalNorm / 2.2) * 0.24);
  const groundstrokeScore = clamp01(
    Math.min(1, lateralNorm / 1.8) * 0.38 + Math.min(1, verticalNorm / 1.5) * 0.12 +
    (1 - overheadRatio) * 0.32 + Math.min(1, peakSpeed / 1.0) * 0.18
  );
  const compactScore = clamp01(
    (1 - Math.min(1, lateralNorm / 2.2)) * 0.34 +
    (1 - Math.min(1, verticalNorm / 2.2)) * 0.26 +
    (1 - overheadRatio) * 0.22 + Math.min(1, peakSpeed / 0.8) * 0.18
  );
  const candidates = [
    { gesture: "overhead_stroke", label: "Geste au-dessus de la tête", score: overheadScore, clues: ["bras dominant élevé", "extension du coude"] },
    { gesture: "groundstroke", label: "Frappe de fond de court", score: groundstrokeScore, clues: ["déplacement du bras autour du plan du tronc"] },
    { gesture: "compact_stroke", label: "Geste compact", score: compactScore, clues: ["amplitude du bras relativement réduite"] },
  ].sort((a, b) => b.score - a.score);
  const best = candidates[0], runnerUp = candidates[1];
  const margin = best.score - runnerUp.score;
  const confidence = Number((best.score * clamp01(usable.length / frames.length)).toFixed(2));
  const overheadContext = tossScore >= 0.48 && kneeRange >= 8;
  const family = best.gesture;
  if (confidence < 0.62 || margin < 0.13) {
    return {
      status: "ambiguous", gesture: null, gesture_family: null, confidence,
      candidates: candidates.map(item => ({ ...item, score: Number(item.score.toFixed(2)) })),
      reason: "Les indices se chevauchent. Coach In ne choisit pas de coup automatiquement : une confirmation du coach est nécessaire.",
      diagnostics: { usable_frames: usable.length, total_frames: frames.length, overhead_ratio: Number(overheadRatio.toFixed(2)), non_dominant_arm_raised_ratio: Number(nonDominantRaisedRatio.toFixed(2)), knee_flexion_range_deg: Number(kneeRange.toFixed(1)) },
      score_type: "heuristic_not_probability",
    };
  }
  let gesture = family;
  let subtype = null;
  let subtypeStatus = "not_resolved";
  if (family === "overhead_stroke") {
    if (overheadContext) { gesture = "serve_candidate"; subtype = "serve"; subtypeStatus = "candidate_only"; }
    else { gesture = "overhead_stroke"; subtypeStatus = "serve_or_smash_unresolved"; }
  } else if (family === "groundstroke") {
    // Coup droit/revers ne sont pas séparables de façon robuste sans orientation fiable du joueur et de la raquette.
    subtypeStatus = "forehand_or_backhand_unresolved";
  } else if (family === "compact_stroke") {
    subtypeStatus = "volley_or_compact_groundstroke_unresolved";
  }
  return {
    status: "candidate", gesture, gesture_family: family, subtype, subtype_status: subtypeStatus,
    label: family === "overhead_stroke" ? "Geste au-dessus de la tête" : family === "groundstroke" ? "Frappe de fond de court" : "Geste compact",
    confidence, candidates: candidates.map(item => ({ ...item, score: Number(item.score.toFixed(2)) })),
    evidence: [...best.clues, ...(nonDominantRaisedRatio >= 0.25 ? ['bras non dominant levé sur une partie de la séquence'] : [])],
    sample_count: usable.length,
    diagnostics: { usable_frames: usable.length, total_frames: frames.length, overhead_ratio: Number(overheadRatio.toFixed(2)), non_dominant_arm_raised_ratio: Number(nonDominantRaisedRatio.toFixed(2)), knee_flexion_range_deg: Number(kneeRange.toFixed(1)), wrist_motion_ratio: Number(wristMotion.toFixed(3)) },
    score_type: "heuristic_not_probability",
    note: "Famille de geste estimée depuis la pose 2D. Le sous-type reste indéterminé lorsque la vidéo ne contient pas assez d'indices. Aucun contact balle-raquette n'est détecté.",
  };
}
