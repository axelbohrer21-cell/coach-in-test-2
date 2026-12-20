const MIN_VISIBILITY = 0.55;
const finite = value => typeof value === "number" && Number.isFinite(value);
const clamp01 = value => Math.max(0, Math.min(1, value));
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

function point(frame, index) {
  const value = frame?.landmarks?.[index];
  return value && (value.visibility ?? 0) >= MIN_VISIBILITY ? value : null;
}
function distance(a, b) { return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null; }
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
function angle(a, b, c) {
  if (!a || !b || !c) return null;
  const u = [a.x - b.x, a.y - b.y], v = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...u) * Math.hypot(...v);
  return d > 0 ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / d))) * 180 / Math.PI : null;
}

/**
 * Classifie prudemment un geste à partir de la cinématique 2D MediaPipe.
 * Le service et le smash sont volontairement regroupés si la vidéo ne contient
 * pas d'indice visuel suffisant pour les distinguer. Aucun impact balle-raquette
 * n'est inféré à partir du seul mouvement du poignet.
 */
export function detectTennisGesture(frames, { handedness = "right" } = {}) {
  const dominant = handedness === "left" ? "left" : "right";
  const wristId = dominant === "left" ? 15 : 16;
  const elbowId = dominant === "left" ? 13 : 14;
  const shoulderId = dominant === "left" ? 11 : 12;
  const otherWristId = dominant === "left" ? 16 : 15;
  if (!Array.isArray(frames) || frames.length < 8) {
    return { status: "insufficient_data", gesture: null, confidence: 0, candidates: [], reason: "Il faut au moins 8 images de pose exploitables pour reconnaître le geste." };
  }

  const rows = frames.map(frame => {
    const wrist = point(frame, wristId), elbow = point(frame, elbowId), shoulder = point(frame, shoulderId);
    const otherWrist = point(frame, otherWristId);
    const leftShoulder = point(frame, 11), rightShoulder = point(frame, 12);
    const leftHip = point(frame, 23), rightHip = point(frame, 24);
    const hip = leftHip && rightHip ? { x: (leftHip.x + rightHip.x) / 2, y: (leftHip.y + rightHip.y) / 2 } : null;
    const shoulderCenter = leftShoulder && rightShoulder ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftShoulder.y + rightShoulder.y) / 2 } : null;
    const kneeLeft = angle(leftHip, point(frame, 25), point(frame, 27));
    const kneeRight = angle(rightHip, point(frame, 26), point(frame, 28));
    return {
      timestamp: Number(frame.timestamp),
      wristAboveShoulder: wrist && shoulder ? shoulder.y - wrist.y : null,
      wristToHip: distance(wrist, hip),
      wristToShoulder: distance(wrist, shoulder),
      elbowAngle: angle(shoulder, elbow, wrist),
      otherWristAboveShoulder: otherWrist && shoulderCenter ? shoulderCenter.y - otherWrist.y : null,
      shoulderWidth: distance(leftShoulder, rightShoulder),
      wristX: wrist?.x ?? null,
      wristY: wrist?.y ?? null,
      kneeFlexion: [kneeLeft, kneeRight].filter(finite).length ? 180 - mean([kneeLeft, kneeRight].filter(finite)) : null,
    };
  });
  const usable = rows.filter(row => finite(row.wristAboveShoulder) && finite(row.wristToShoulder) && finite(row.elbowAngle));
  if (usable.length < Math.max(8, Math.ceil(frames.length * 0.45))) {
    return { status: "insufficient_visibility", gesture: null, confidence: 0, candidates: [], reason: "Le bras dominant est trop souvent masqué ou hors champ. Refilmer avec le joueur entier visible." };
  }

  const above = usable.filter(row => row.wristAboveShoulder > 0.015);
  const clearlyAbove = usable.filter(row => row.wristAboveShoulder > 0.08);
  const overheadRatio = above.length / usable.length;
  const elbowExtension = usable.filter(row => row.elbowAngle >= 115).length / usable.length;
  const nonDominantRaised = usable.filter(row => finite(row.otherWristAboveShoulder) && row.otherWristAboveShoulder > 0.015).length / usable.length;
  const wristXs = usable.map(row => row.wristX).filter(finite);
  const wristYs = usable.map(row => row.wristY).filter(finite);
  const lateralRange = wristXs.length ? Math.max(...wristXs) - Math.min(...wristXs) : 0;
  const verticalRange = wristYs.length ? Math.max(...wristYs) - Math.min(...wristYs) : 0;
  const kneeValues = usable.map(row => row.kneeFlexion).filter(finite);
  const kneeRange = kneeValues.length ? Math.max(...kneeValues) - Math.min(...kneeValues) : 0;
  const overheadScore = clamp01(overheadRatio * 0.45 + (clearlyAbove.length / usable.length) * 0.25 + elbowExtension * 0.2 + Math.min(1, verticalRange / 0.28) * 0.1);
  const serveContext = clamp01(nonDominantRaised * 0.55 + Math.min(1, kneeRange / 24) * 0.2 + Math.min(1, verticalRange / 0.3) * 0.25);
  const groundstrokeScore = clamp01(Math.min(1, lateralRange / 0.3) * 0.42 + Math.min(1, verticalRange / 0.22) * 0.2 + (1 - overheadRatio) * 0.38);
  const compactScore = clamp01((1 - Math.min(1, lateralRange / 0.42)) * 0.45 + (1 - Math.min(1, verticalRange / 0.38)) * 0.35 + (1 - overheadRatio) * 0.2);
  const candidates = [
    { gesture: "serve", label: "Service", score: overheadScore * (0.72 + serveContext * 0.28), clues: ["bras dominant au-dessus de l'épaule", "extension du coude", ...(nonDominantRaised > 0.2 ? ["bras non dominant levé"] : []), ...(kneeRange > 12 ? ["variation de flexion des jambes"] : [])] },
    { gesture: "overhead", label: "Geste aérien (service ou smash)", score: overheadScore, clues: ["bras dominant au-dessus de l'épaule", "mouvement du bras ample"] },
    { gesture: "forehand", label: "Coup droit", score: groundstrokeScore * 0.96, clues: ["déplacement latéral du bras", "bras dominant principalement sous l'épaule"] },
    { gesture: "backhand", label: "Revers", score: groundstrokeScore * 0.9, clues: ["déplacement latéral du bras", "bras dominant principalement sous l'épaule"] },
    { gesture: "volley", label: "Volée", score: compactScore * 0.82, clues: ["mouvement relativement compact"] },
  ].sort((a, b) => b.score - a.score);
  const best = candidates[0], runnerUp = candidates[1];
  const confidence = Number(best.score.toFixed(2));
  const margin = best.score - runnerUp.score;
  if (confidence < 0.58 || margin < 0.1) {
    return { status: "ambiguous", gesture: null, confidence, candidates: candidates.slice(0, 3).map(item => ({ ...item, score: Number(item.score.toFixed(2)) })), reason: "Les indices visuels ne permettent pas de distinguer le geste avec assez de fiabilité. Choisis ou confirme le geste manuellement." };
  }
  return {
    status: "detected",
    gesture: best.gesture,
    label: best.label,
    confidence,
    candidates: candidates.slice(0, 3).map(item => ({ ...item, score: Number(item.score.toFixed(2)) })),
    evidence: best.clues,
    sample_count: usable.length,
    note: "Reconnaissance indicative fondée sur la pose 2D. Le service et le smash peuvent être confondus sans contexte de jeu ni suivi de balle ; confirmation du coach recommandée.",
  };
}
