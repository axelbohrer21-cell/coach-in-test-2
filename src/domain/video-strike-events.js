const finite = value => typeof value === "number" && Number.isFinite(value);
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const point = (frame, index, threshold) => {
  const p = frame?.landmarks?.[index];
  return p && finite(p.x) && finite(p.y) && Number(p.visibility ?? 0) >= threshold ? p : null;
};
const distance = (a, b) => a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;

/**
 * Détecte des fenêtres de mouvement du bras qui méritent une revue du coach.
 * Ce module ne détecte PAS le contact balle-raquette et ne confirme jamais une frappe.
 * Les seuils sont des heuristiques de présélection, pas une probabilité.
 */
export function detectStrikeCandidates(frames, { handedness = "right", minVisibility = 0.65, minPeakBodyWidthsPerSecond = 1.8, mergeWindowSeconds = 0.35 } = {}) {
  const empty = (status, reason) => ({
    status, events: [], rejected: [], sample_count: Array.isArray(frames) ? frames.length : 0,
    score_type: "heuristic_not_probability", confirmed_count: 0, probable_count: 0, candidate_count: 0, reason
  });
  if (!Array.isArray(frames) || frames.length < 7) return empty("insufficient_data", "Séquence trop courte pour étudier une phase de préparation, d'accélération et de décélération.");
  const side = handedness === "left" ? "left" : "right";
  const wristId = side === "left" ? 15 : 16;
  const elbowId = side === "left" ? 13 : 14;
  const shoulderId = side === "left" ? 11 : 12;
  const rows = frames.map((frame, index) => {
    const timestamp = Number(frame?.timestamp);
    const wrist = point(frame, wristId, minVisibility);
    const elbow = point(frame, elbowId, minVisibility);
    const shoulder = point(frame, shoulderId, minVisibility);
    const leftShoulder = point(frame, 11, minVisibility);
    const rightShoulder = point(frame, 12, minVisibility);
    const scale = distance(leftShoulder, rightShoulder);
    return { index, timestamp, wrist, elbow, shoulder, scale };
  });
  const rejected = [];
  for (let i = 1; i < rows.length; i++) {
    const dt = rows[i].timestamp - rows[i - 1].timestamp;
    if (!finite(rows[i].timestamp) || !finite(rows[i - 1].timestamp) || dt <= 0 || dt > 0.20) {
      rejected.push({ index: i, timestamp: finite(rows[i].timestamp) ? rows[i].timestamp : null, reason: "temporal_gap_or_invalid_timestamp" });
    }
  }
  const speeds = rows.map((row, i) => {
    if (i === 0) return null;
    const prev = rows[i - 1];
    const dt = row.timestamp - prev.timestamp;
    const delta = distance(row.wrist, prev.wrist);
    if (!finite(dt) || dt <= 0 || dt > 0.20 || delta === null || !finite(row.scale) || row.scale <= 0) return null;
    return { value: delta / dt / row.scale, timestamp: (row.timestamp + prev.timestamp) / 2, index: i, dt };
  });
  const validSpeeds = speeds.filter(Boolean).map(item => item.value);
  if (validSpeeds.length < 6) return { ...empty("insufficient_tracking", "Pas assez d'échantillons consécutifs du poignet dominant et des épaules."), rejected };
  const center = median(validSpeeds) ?? 0;
  const mad = median(validSpeeds.map(value => Math.abs(value - center))) ?? 0;
  const threshold = Math.max(minPeakBodyWidthsPerSecond, center + 3 * mad);
  const peaks = [];
  for (let i = 2; i < speeds.length - 2; i++) {
    const current = speeds[i], before = speeds[i - 1], after = speeds[i + 1];
    if (!current || !before || !after) continue;
    if (current.value < threshold || current.value < before.value || current.value < after.value) continue;
    const window = rows.slice(Math.max(0, i - 2), Math.min(rows.length, i + 3));
    const continuous = window.length === 5 && window.every((row, offset) =>
      row.wrist && row.elbow && row.shoulder &&
      (offset === 0 || row.timestamp - window[offset - 1].timestamp <= 0.20)
    );
    if (!continuous) {
      rejected.push({ index: i, timestamp: current.timestamp, reason: "insufficient_multi_joint_continuity" });
      continue;
    }
    const elbowAngles = window.map(row => {
      const a = [row.shoulder.x - row.elbow.x, row.shoulder.y - row.elbow.y];
      const b = [row.wrist.x - row.elbow.x, row.wrist.y - row.elbow.y];
      const denom = Math.hypot(...a) * Math.hypot(...b);
      return denom > 0 ? Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / denom))) * 180 / Math.PI : null;
    }).filter(finite);
    const elbowChange = elbowAngles.length >= 4 ? Math.max(...elbowAngles) - Math.min(...elbowAngles) : 0;
    const elbowSpeeds = window.slice(1).map((row, index) => {
      const previous = window[index], dt = row.timestamp - previous.timestamp;
      const delta = distance(row.elbow, previous.elbow);
      return delta !== null && finite(dt) && dt > 0 ? delta / dt / row.scale : null;
    }).filter(finite);
    const maxElbowSpeed = elbowSpeeds.length ? Math.max(...elbowSpeeds) : 0;
    if (elbowChange < 8 || maxElbowSpeed < 0.12) {
      rejected.push({ index: i, timestamp: current.timestamp, reason: "no_supporting_elbow_dynamics", elbow_angle_range_deg: Number(elbowChange.toFixed(1)), elbow_peak_speed_body_widths_per_second: Number(maxElbowSpeed.toFixed(2)) });
      continue;
    }
    peaks.push({
      timestamp_seconds: Number(current.timestamp.toFixed(3)),
      peak_speed_body_widths_per_second: Number(current.value.toFixed(2)),
      elbow_angle_range_deg: Number(elbowChange.toFixed(1)),
      elbow_peak_speed_body_widths_per_second: Number(maxElbowSpeed.toFixed(2)),
      evidence: ["pic de vitesse 2D du poignet dominant", "continuité locale poignet-coude-épaule", "variation de l'angle du coude"],
      limitations: ["Aucun contact balle-raquette observé", "Un mouvement rapide sans frappe peut produire un candidat", "La perspective caméra influence les vitesses 2D"],
      status: "candidate",
      confidence: null,
      confirmation: "coach_required"
    });
  }
  const events = [];
  for (const peak of peaks) {
    const previous = events[events.length - 1];
    if (previous && peak.timestamp_seconds - previous.timestamp_seconds <= mergeWindowSeconds) {
      if (peak.peak_speed_body_widths_per_second > previous.peak_speed_body_widths_per_second) events[events.length - 1] = peak;
    } else events.push(peak);
  }
  return {
    status: events.length ? "candidates_available" : "no_candidate",
    events,
    rejected,
    sample_count: frames.length,
    candidate_count: events.length,
    probable_count: 0,
    confirmed_count: 0,
    threshold_body_widths_per_second: Number(threshold.toFixed(2)),
    score_type: "heuristic_not_probability",
    note: "Les événements sont uniquement des candidats de mouvement. Sans observation explicite du contact balle-raquette, aucune frappe n'est déclarée probable ou confirmée."
  };
}
