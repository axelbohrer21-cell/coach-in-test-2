const MIN_VISIBILITY = 0.45;

const INDICATOR_RULES = [
  { test: /position du coude|hauteur du coude|angle du coude|flexion du coude/i, metrics: ["left_elbow", "right_elbow"] },
  { test: /angle bras.tronc|angle du bras/i, metrics: ["left_arm_torso", "right_arm_torso"] },
  { test: /rotation des épaules|orientation des épaules/i, metrics: ["shoulder_tilt_deg"] },
  { test: /rotation du bassin/i, metrics: ["pelvis_tilt_deg"] },
  { test: /flexion des jambes|extension des jambes|flexion du genou/i, metrics: ["left_knee_flexion_proxy_deg", "right_knee_flexion_proxy_deg"] },
  { test: /placement des appuis|écartement des appuis|largeur des appuis/i, metrics: ["stance_width_to_body_height_ratio"] },
  { test: /position du tronc|inclinaison du tronc/i, metrics: ["trunk_lean_from_vertical_deg"] },
  { test: /replacement|déplacement latéral|trajectoire du bassin/i, metrics: ["body_center_path_image_ratio"] },
];

const METRIC_LABELS = {
  left_elbow: "Angle du coude gauche",
  right_elbow: "Angle du coude droit",
  left_arm_torso: "Angle bras-tronc gauche",
  right_arm_torso: "Angle bras-tronc droit",
  shoulder_tilt_deg: "Inclinaison 2D des épaules",
  pelvis_tilt_deg: "Inclinaison 2D du bassin",
  left_knee_flexion_proxy_deg: "Flexion 2D estimée du genou gauche",
  right_knee_flexion_proxy_deg: "Flexion 2D estimée du genou droit",
  stance_width_to_body_height_ratio: "Écartement relatif des appuis dans l’image",
  trunk_lean_from_vertical_deg: "Inclinaison apparente du tronc",
  body_center_path_image_ratio: "Trajectoire apparente du bassin dans l’image",
};

const finite = value => typeof value === "number" && Number.isFinite(value);

function wristFor(frame, handedness) {
  const index = handedness === "left" ? 15 : 16;
  const point = frame?.landmarks?.[index];
  return point && (point.visibility ?? 0) >= MIN_VISIBILITY ? point : null;
}

/**
 * Segments a clip into observable movement phases using dominant-wrist image motion.
 * The peak is explicitly a movement proxy, never a detected racket-ball impact.
 */
export function segmentGesturePhases(frames, { handedness = "right" } = {}) {
  if (!Array.isArray(frames) || frames.length < 4) return {
    available: false,
    reason: "Pas assez d’images fiables pour segmenter le mouvement.",
    phases: [],
    impact_detection: "not_available",
  };
  const samples = frames.map((frame, index) => ({ frame, index, wrist: wristFor(frame, handedness) }));
  const speeds = samples.map((sample, index) => {
    if (!sample.wrist || index === 0 || !samples[index - 1].wrist) return null;
    const previous = samples[index - 1];
    const dt = Number(sample.frame.timestamp) - Number(previous.frame.timestamp);
    if (!(dt > 0)) return null;
    return Math.hypot(sample.wrist.x - previous.wrist.x, sample.wrist.y - previous.wrist.y) / dt;
  });
  const valid = speeds.map((speed, index) => ({ speed, index })).filter(row => finite(row.speed));
  if (valid.length < 3) return {
    available: false,
    reason: "Poignet dominant insuffisamment visible pour estimer les phases.",
    phases: [],
    impact_detection: "not_available",
  };
  const peak = valid.reduce((best, row) => row.speed > best.speed ? row : best, valid[0]);
  const peakRatio = peak.speed > 0 ? valid.filter(row => row.speed >= peak.speed * 0.65).length / valid.length : 0;
  const first = frames[0], last = frames[frames.length - 1], peakFrame = frames[peak.index];
  const phases = [
    { id: "preparation", label: "Préparation présumée", start_seconds: Number(first.timestamp), end_seconds: Number(peakFrame.timestamp), confidence: "faible", basis: "Début de séquence jusqu’au pic de déplacement du poignet." },
    { id: "acceleration_proxy", label: "Phase dynamique présumée", start_seconds: Number(peakFrame.timestamp), end_seconds: Number(last.timestamp), confidence: peakRatio >= 0.2 ? "moyenne" : "faible", basis: "Pic de déplacement du poignet dominant ; ne mesure ni vitesse de raquette ni accélération réelle." },
    { id: "follow_through", label: "Fin de geste / accompagnement présumé", start_seconds: Number(last.timestamp), end_seconds: Number(last.timestamp), confidence: "faible", basis: "Dernier échantillon disponible ; la fin réelle du geste n’est pas identifiée par détection de balle." },
  ];
  return {
    available: true,
    phases,
    peak_wrist_motion: { timestamp_seconds: Number(peakFrame.timestamp), image_units_per_second: Number(peak.speed.toFixed(4)), sample_count: valid.length },
    impact_detection: "not_detected",
    note: "Aucun contact raquette-balle n’est détecté. Le pic du poignet est uniquement un repère cinématique 2D approximatif.",
  };
}

function sourceMetricKey(key) {
  return ({
    left_elbow: "left_elbow_interior_angle_deg",
    right_elbow: "right_elbow_interior_angle_deg",
  })[key] || key;
}

function summarizeFramesMetric(frames, key) {
  const sourceKey = sourceMetricKey(key);
  const values = (frames || []).filter(frame => frame.visibility >= MIN_VISIBILITY)
    .map(frame => frame.frame_metrics?.[sourceKey] ?? frame.joint_angles?.[key])
    .filter(finite);
  if (values.length < 3) return null;
  return {
    label: METRIC_LABELS[key] || key,
    mean: Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)),
    min: Math.min(...values),
    max: Math.max(...values),
    valid_samples: values.length,
  };
}

function summarizeMetric(pose, key) {
  const sourceKey = sourceMetricKey(key);
  const summary = pose?.summary?.metrics?.[sourceKey];
  if (summary && (finite(summary.mean) || finite(summary.total))) return {
    label: METRIC_LABELS[key] || key,
    mean: finite(summary.mean) ? Number(summary.mean) : null,
    total: finite(summary.total) ? Number(summary.total) : null,
    min: finite(summary.min) ? Number(summary.min) : null,
    max: finite(summary.max) ? Number(summary.max) : null,
    valid_samples: Math.max(0, Math.floor(Number(summary.valid_samples ?? summary.count ?? 0))),
  };
  return summarizeFramesMetric(pose?.frames || [], key);
}

export function buildTargetedVideoEvidence(pose, { strokeType = "general", handedness = "right", indicators = [] } = {}) {
  const selected = [...new Set((Array.isArray(indicators) ? indicators : []).map(value => String(value || "").trim()).filter(Boolean))].slice(0, 20);
  const phases = segmentGesturePhases(pose?.frames || [], { handedness });
  const dominantSide = handedness === "left" ? "left" : "right";
  const evidence = selected.map(indicator => {
    const rule = INDICATOR_RULES.find(candidate => candidate.test.test(indicator));
    const candidateMetrics = rule?.metrics || [];
    const metricsForPlayer = candidateMetrics.filter(key =>
      !["left_elbow", "right_elbow", "left_arm_torso", "right_arm_torso"].includes(key) ||
      key.startsWith(dominantSide + "_")
    );
    const measurements = metricsForPlayer.map(key => ({ key, ...summarizeMetric(pose, key) })).filter(item => item.label && item.valid_samples >= 3);
    const phaseEvidence = phases.available ? phases.phases.map(phase => {
      const phaseFrames = (pose?.frames || []).filter(frame =>
        Number(frame.timestamp) >= phase.start_seconds && Number(frame.timestamp) <= phase.end_seconds
      );
      const phaseMeasurements = metricsForPlayer.map(key => ({ key, ...summarizeFramesMetric(phaseFrames, key) }))
        .filter(item => item.label && item.valid_samples >= 3);
      return {
        phase_id: phase.id,
        phase_label: phase.label,
        start_seconds: phase.start_seconds,
        end_seconds: phase.end_seconds,
        measurements: phaseMeasurements,
      };
    }).filter(phase => phase.measurements.length) : [];
    return {
      indicator,
      status: measurements.length ? "measured_context_only" : "coach_visual_review_required",
      measurements,
      phase_evidence: phaseEvidence,
      note: measurements.length
        ? "Repères géométriques 2D descriptifs uniquement. Ils ne suffisent pas à valider la qualité technique de cet indicateur."
        : "Aucune mesure automatique fiable n’est disponible pour cet indicateur avec les repères corporels actuels. Vérification visuelle par le coach requise.",
    };
  });
  return {
    version: 1,
    stroke_type: String(strokeType || "general"),
    handedness: handedness === "left" ? "left" : "right",
    phases,
    indicators: evidence,
    measured_indicators: evidence.filter(item => item.status === "measured_context_only").length,
    manual_review_indicators: evidence.filter(item => item.status !== "measured_context_only").length,
    safety_note: "Aucune conclusion technique automatique, aucun angle idéal universel et aucune détection de contact balle-raquette ne sont revendiqués.",
  };
}
