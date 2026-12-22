import { segmentGesturePhases as segmentMotionPhases } from "./video-motion-segmentation.js";

const MIN_VISIBILITY = 0.45;

const INDICATOR_RULES = [
  { test: /hauteur du coude/i, metrics: ["left_elbow_height_relative_to_shoulder_ratio", "right_elbow_height_relative_to_shoulder_ratio"] },
  { test: /position du coude/i, metrics: [] },
  { test: /^coude$/i, metrics: ["left_elbow", "right_elbow"] },
  { test: /angle du coude|flexion du coude/i, metrics: ["left_elbow", "right_elbow"] },
  { test: /angle bras.tronc|angle du bras/i, metrics: ["left_arm_torso", "right_arm_torso"] },
  { test: /^(?:genou|jambes?)$/i, metrics: ["left_knee_flexion_proxy_deg", "right_knee_flexion_proxy_deg"] },
  { test: /flexion des jambes|extension des jambes|(?:flexion|extension|angle) du genou/i, metrics: ["left_knee_flexion_proxy_deg", "right_knee_flexion_proxy_deg"] },
  { test: /^(?:appuis?|pieds?)$/i, metrics: ["stance_width_to_body_height_ratio"] },
  { test: /placement des appuis|écartement des appuis|largeur des appuis/i, metrics: ["stance_width_to_body_height_ratio"] },
  { test: /^(?:tronc|posture)$/i, metrics: ["trunk_lean_from_vertical_deg"] },
  { test: /position du tronc|inclinaison du tronc/i, metrics: ["trunk_lean_from_vertical_deg"] },
  { test: /^(?:replacement|déplacement)$/i, metrics: ["body_center_path_image_ratio"] },
  { test: /replacement|déplacement latéral|trajectoire du bassin/i, metrics: ["body_center_path_image_ratio"] },
];

const METRIC_LABELS = {
  left_elbow: "Angle du coude gauche",
  right_elbow: "Angle du coude droit",
  left_elbow_height_relative_to_shoulder_ratio: "Hauteur relative du coude gauche par rapport à l’épaule",
  right_elbow_height_relative_to_shoulder_ratio: "Hauteur relative du coude droit par rapport à l’épaule",
  left_arm_torso: "Angle bras-tronc gauche",
  right_arm_torso: "Angle bras-tronc droit",
  shoulder_tilt_deg: "Inclinaison 2D des épaules",
  pelvis_tilt_deg: "Inclinaison 2D du bassin",
  left_knee_flexion_proxy_deg: "Flexion 2D estimée du genou gauche",
  right_knee_flexion_proxy_deg: "Flexion 2D estimée du genou droit",
  stance_width_to_body_height_ratio: "Écartement relatif des appuis dans l’image",
  trunk_lean_from_vertical_deg: "Inclinaison apparente du tronc",
  body_center_path_image_ratio: "Distance cumulée apparente du bassin dans l’image",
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
export function segmentGesturePhases(frames, options = {}) {
  return segmentMotionPhases(frames, options);
}

function sourceMetricKey(key) {
  return ({
    left_elbow: "left_elbow_interior_angle_deg",
    right_elbow: "right_elbow_interior_angle_deg",
  })[key] || key;
}

function longestContiguousTrackedRun(frames) {
  const observed = (Array.isArray(frames) ? frames : []).map((frame, sourceIndex) => ({ frame, sourceIndex }))
    .filter(item => item.frame?.tracking_status === "tracked" && Number.isFinite(Number(item.frame?.timestamp)));
  let best = [], current = [];
  for (const item of observed) {
    if (current.length && item.sourceIndex !== current[current.length - 1].sourceIndex + 1) {
      if (current.length > best.length) best = current;
      current = [];
    }
    current.push(item);
  }
  if (current.length > best.length) best = current;
  return best.map(item => item.frame);
}

function summarizeFramesMetric(frames, key) {
  const sourceKey = sourceMetricKey(key);
  const values = (frames || []).filter(frame => frame?.tracking_status === 'tracked' && frame.visibility >= MIN_VISIBILITY)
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
  const validSamples = Number(summary?.valid_samples ?? summary?.count ?? 0);
  // A summary is authoritative only when it explicitly carries enough valid
  // observations. Otherwise, recompute from tracked frame-level evidence.
  if (summary && Number.isInteger(validSamples) && validSamples >= 3 &&
      (finite(summary.mean) || finite(summary.total))) return {
    label: METRIC_LABELS[key] || key,
    mean: finite(summary.mean) ? Number(summary.mean) : null,
    total: finite(summary.total) ? Number(summary.total) : null,
    min: finite(summary.min) ? Number(summary.min) : null,
    max: finite(summary.max) ? Number(summary.max) : null,
    valid_samples: validSamples,
  };
  return summarizeFramesMetric(pose?.frames || [], key);
}

function targetedGuidance(indicator, measurements) {
  const value = String(indicator || "").toLocaleLowerCase("fr");
  const measured = (measurements || []).map(item => {
    const unit = item.key?.includes("ratio") ? " (ratio image)" : "°";
    const average = Number.isFinite(item.mean) ? item.mean.toFixed(1).replace(".", ",") + unit : null;
    const range = Number.isFinite(item.min) && Number.isFinite(item.max)
      ? " ; plage observée " + item.min.toFixed(1).replace(".", ",") + " à " + item.max.toFixed(1).replace(".", ",") + unit
      : "";
    if (item.key === "body_center_path_image_ratio" && Number.isFinite(item.total)) {
      return item.label + " : " + item.total.toFixed(3).replace(".", ",") + " (ratio image cumulé), calculé sur " + item.valid_samples + " observations exploitables ; ce n’est ni une distance terrain ni une vitesse.";
    }
    return item.label + " : moyenne " + (average || "non disponible") + range + " sur " + item.valid_samples + " images exploitables.";
  }).join(" ");
  let focus = "Ce critère ne dispose pas encore d’une mesure automatique suffisamment fiable. Le coach doit le vérifier directement sur la vidéo et utiliser les repères de dessin pour matérialiser la zone à corriger.";
  if (/hauteur du coude/.test(value)) focus = "Comparer la hauteur du coude dominant à la ligne de l’épaule sur les images-clés. La valeur est un écart vertical relatif à la longueur apparente du tronc ; elle dépend du plan caméra et ne décrit pas à elle seule la qualité du geste.";
  else if (/bras non dominant|bras libre/.test(value)) focus = "Observer uniquement le bras non dominant : son rôle d’équilibre, son orientation et son accompagnement pendant la préparation et la frappe. Ne pas lui attribuer les mesures du coude dominant ; une validation visuelle du coach est nécessaire.";
  else if (/coude|bras/.test(value)) focus = "Vérifier sur les images-clés si la position et l’angle du bras correspondent à l’intention du geste, notamment entre la préparation et l’accompagnement. Ajuster uniquement après validation visuelle du coach.";
  else if (/épaule/.test(value)) focus = "Observer l’orientation apparente des épaules et sa coordination avec le bassin au fil du geste. Chercher une organisation fluide et adaptée à la frappe, sans imposer un angle universel.";
  else if (/bassin/.test(value)) focus = "Observer la coordination du bassin avec les épaules et les appuis. Vérifier si l’organisation corporelle sert bien la direction et l’intention de frappe.";
  else if (/genou|jambe|flexion|extension/.test(value)) focus = "Vérifier la flexion pendant la préparation puis l’extension au moment de pousser. La mesure 2D décrit une posture visible, mais ne suffit pas à juger la force ni le timing exact.";
  else if (/appui|équilibre|stance/.test(value)) focus = "Observer la largeur et la stabilité des appuis au moment où le joueur se prépare et frappe. Chercher une base adaptée à la balle, sans écarter les pieds artificiellement.";
  else if (/tronc|inclinaison/.test(value)) focus = "Vérifier si l’inclinaison du tronc aide le joueur à garder une distance de frappe confortable et son équilibre. Comparer les images de préparation et de fin de geste.";
  else if (/replacement|déplacement|trajectoire/.test(value)) focus = "Observer le déplacement du centre du corps et le replacement après la frappe. Vérifier si le joueur retrouve une position utile sans perdre l’équilibre.";
  else if (/contact|hauteur|distance par rapport à la balle/.test(value)) focus = "Le point de contact et la distance à la balle ne sont pas directement mesurés de façon fiable ici. Repérer l’instant de frappe sur la vidéo, puis annoter la position de la balle, du corps et de la raquette pour vérifier le placement.";
  else if (/raquette|poignet|lancer/.test(value)) focus = "La trajectoire de la raquette, le poignet et le lancer de balle ne sont pas suivis de façon fiable par les repères corporels actuels. Utiliser le ralenti et les annotations pour contrôler précisément cet élément.";
  return {
    measurement_summary: measured || "Aucune mesure automatique exploitable n’a été obtenue pour ce critère.",
    improvement_focus: focus,
    interpretation: measurements?.length
      ? "Les valeurs décrivent uniquement la géométrie 2D visible dans cette prise de vue. Elles ne prouvent pas à elles seules une faute technique."
      : "L’analyse ne dispose pas de repère fiable pour mesurer ce critère dans cette vidéo."
  };
}


/**
 * Produces a criterion-only, descriptive observation for one keyframe.
 * It deliberately avoids normative "too high/too low" claims without a
 * validated stroke/phase-specific coaching threshold.
 */
export function describeTargetedKeyframeCriterion(indicator, values = {}, handedness = "right") {
  const label = String(indicator || "").toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const entries = Object.entries(values || {}).filter(([, value]) => finite(value));
  const side = handedness === "left" ? "left" : "right";
  const choose = (...keys) => {
    for (const key of keys) {
      const match = entries.find(([name]) => name === key);
      if (match) return { key: match[0], value: match[1] };
    }
    return null;
  };
  let metric = null;
  let observation = "";
  let technicalNote = "Repère descriptif 2D uniquement. Son adéquation technique dépend du coup, de la phase, de la morphologie et du point de vue caméra ; validation du coach requise.";

  // Shoulder/pelvis tilt is not axial rotation. Do not let broad "inclinaison"
  // matching fall through to the trunk metric for these explicit criteria.
  if (/epaule|shoulder|bassin|pelvis/.test(label)) {
    return {
      status: "not_observable",
      observation: "La rotation axiale de l’épaule ou du bassin n’est pas mesurable de façon fiable à partir de cette projection 2D.",
      technical_note: "L’inclinaison apparente de la ligne des épaules ou du bassin ne permet pas de conclure à une rotation. Observation visuelle du coach requise."
    };
  }

  if (/hauteur du coude/.test(label)) {
    metric = choose(side + "_elbow_height_relative_to_shoulder_ratio");
    if (metric) {
      const position = Math.abs(metric.value) <= 0.015 ? "à hauteur apparente de l’épaule" : metric.value > 0 ? "au-dessus du niveau apparent de l’épaule" : "en dessous du niveau apparent de l’épaule";
      observation = "Coude " + position + " (écart vertical relatif : " + metric.value.toFixed(3) + ").";
      technicalNote = "La mesure décrit la hauteur projetée du coude par rapport à l’épaule, pas un défaut universel. Vérifier si cette position est adaptée à la phase et au coup observés.";
    }
  } else if (/^(?:coude|angle du coude|flexion du coude)$/.test(label)) {
    metric = choose(side + "_elbow_interior_angle_deg", side + "_elbow");
    if (metric) observation = "Angle apparent du coude : " + metric.value.toFixed(1) + "°.";
  } else if (/angle bras.tronc|angle du bras/.test(label)) {
    metric = choose(side + "_arm_torso");
    if (metric) observation = "Angle apparent bras-tronc : " + metric.value.toFixed(1) + "°.";
  } else if (/genou|jambe|flexion|extension/.test(label)) {
    const leftKnee = choose("left_knee_flexion_proxy_deg");
    const rightKnee = choose("right_knee_flexion_proxy_deg");
    const kneeParts = [];
    if (leftKnee) kneeParts.push("gauche " + leftKnee.value.toFixed(1) + "°");
    if (rightKnee) kneeParts.push("droit " + rightKnee.value.toFixed(1) + "°");
    metric = leftKnee || rightKnee;
    if (metric) observation = "Flexion 2D estimée des genoux : " + kneeParts.join(" · ") + ".";
  } else if (/appui|pied|stance|ecartement/.test(label)) {
    metric = choose("stance_width_to_body_height_ratio", "foot_spacing_image_ratio");
    if (metric) observation = "Écartement relatif des appuis dans l’image : " + metric.value.toFixed(3) + ".";
  } else if (/replacement|deplacement|trajectoire/.test(label)) {
    metric = choose("body_center_path_image_ratio");
    if (metric) observation = "Distance cumulée apparente du bassin dans l’image : " + metric.value.toFixed(3) + " (ratio image, pas une distance terrain ni une vitesse).";
  } else if (/tronc|inclinaison|posture/.test(label)) {
    metric = choose("trunk_lean_from_vertical_deg");
    if (metric) observation = "Inclinaison apparente du tronc : " + metric.value.toFixed(1) + "°.";
  }

  if (!metric) {
    return {
      status: "not_observable",
      observation: "Aucune mesure ciblée exploitable sur cette image-clé. Observation du coach requise.",
      technical_note: "Ne pas déduire un défaut sans repère visuel suffisant."
    };
  }
  return { status: "descriptive_2d", observation, technical_note: technicalNote };
}

export function buildTargetedVideoEvidence(pose, { strokeType = "general", handedness = "right", indicators = [] } = {}) {
  const selected = [...new Set((Array.isArray(indicators) ? indicators : []).map(value => String(value || "").trim()).filter(Boolean))].slice(0, 20);
  const phases = segmentGesturePhases(pose?.frames || [], { handedness });
  const contiguousTrackedFrames = longestContiguousTrackedRun(pose?.frames || []);
  const dominantSide = handedness === "left" ? "left" : "right";
  const evidence = selected.map(indicator => {
    const rule = INDICATOR_RULES.find(candidate => candidate.test.test(indicator));
    const candidateMetrics = rule?.metrics || [];
    const metricsForPlayer = candidateMetrics.filter(key =>
      !["left_elbow", "right_elbow", "left_arm_torso", "right_arm_torso",
        "left_elbow_height_relative_to_shoulder_ratio", "right_elbow_height_relative_to_shoulder_ratio"].includes(key) ||
      key.startsWith(dominantSide + "_")
    );
    const measurements = metricsForPlayer.map(key => ({ key, ...summarizeMetric(pose, key) })).filter(item => item.label && item.valid_samples >= 3);
    const phaseEvidence = phases.available ? phases.phases.map(phase => {
      const phaseFrames = contiguousTrackedFrames.filter(frame =>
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
    const guidance = targetedGuidance(indicator, measurements);
    return {
      indicator,
      status: measurements.length ? "measured_context_only" : "coach_visual_review_required",
      measurements,
      ...guidance,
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
    gesture_detection: pose?.gesture_detection || null,
    indicators: evidence,
    measured_indicators: evidence.filter(item => item.status === "measured_context_only").length,
    manual_review_indicators: evidence.filter(item => item.status !== "measured_context_only").length,
    safety_note: "Aucune conclusion technique automatique, aucun angle idéal universel et aucune détection de contact balle-raquette ne sont revendiqués.",
  };
}
