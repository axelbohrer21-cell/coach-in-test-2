import reference from "../data/tennis-biomechanical-reference.json" with { type: "json" };

export const TENNIS_BIOMECHANICAL_REFERENCE = reference;

export function listBiomechanicalMeasures({ stroke, phase } = {}) {
  return reference.measures.filter((measure) =>
    (!stroke || measure.stroke === stroke) &&
    (!phase || measure.phase === phase)
  );
}

export function getBiomechanicalMeasure(measureId) {
  return reference.measures.find((measure) => measure.id === measureId) ?? null;
}

export function getBiomechanicalSources(measure) {
  return (measure?.source_ids ?? [])
    .map((sourceId) => reference.sources.find((source) => source.id === sourceId))
    .filter(Boolean);
}

/**
 * Returns a descriptive comparison only. It never labels a player as correct
 * or incorrect: published group statistics are not individual coaching norms.
 */
export function compareWithPublishedMeasure(measureId, observedValue, {
  unit,
  compatibleMethod = false,
  compatibleView = false,
} = {}) {
  const measure = getBiomechanicalMeasure(measureId);
  if (!measure || !Number.isFinite(observedValue) || unit !== measure.unit) {
    return { status: "not_comparable", reason: "measure_or_unit_mismatch" };
  }
  if (!compatibleMethod || !compatibleView) {
    return { status: "not_comparable", reason: "method_or_camera_view_not_confirmed" };
  }
  return {
    status: "descriptive_comparison_only",
    observed_value: observedValue,
    reference_mean: measure.mean,
    reference_sd: measure.sd,
    unit: measure.unit,
    difference_from_mean: observedValue - measure.mean,
    source_ids: measure.source_ids,
    warning: "La moyenne d'un groupe publié n'est pas une norme individuelle ni une consigne technique.",
  };
}

/**
 * Strict capture gate. Missing evidence is treated as a failure, never as an
 * implicit pass. This does not prove scientific equivalence; it only blocks
 * obviously incompatible comparisons before the coach reviews them.
 */
export function assessMeasurementCapture(measureId, capture = {}) {
  const measure = getBiomechanicalMeasure(measureId);
  if (!measure) return { status: "rejected", reasons: ["unknown_measure"] };
  const reasons = [];
  if (capture.definitionMatched !== true) reasons.push("measurement_definition_not_verified");
  if (capture.coordinateSystemMatched !== true) reasons.push("coordinate_system_not_verified");
  if (capture.cameraCompatible !== true) reasons.push("camera_geometry_not_verified");
  if (capture.landmarksVisible !== true) reasons.push("required_landmarks_not_fully_visible");
  if (measure.unit === "m" && capture.spatialCalibration !== true) reasons.push("spatial_calibration_missing");
  if (measure.unit === "m_per_s" || measure.unit === "deg_per_s" || measure.unit === "ms_before_impact" || measure.unit === "s_before_impact") {
    if (capture.highSpeedCapture !== true) reasons.push("high_speed_capture_not_confirmed");
    if (capture.timestampsSynchronized !== true) reasons.push("timestamps_not_synchronized");
  }
  if (measure.id.includes("racket") && capture.racketTracked !== true) reasons.push("racket_tracking_missing");
  if (measure.phase === "contact_window" && capture.ballRacketContactVerified !== true) reasons.push("ball_racket_contact_not_verified");
  if (reasons.length) return { status: "rejected", reasons };
  return {
    status: "coach_review_required",
    reasons: [],
    warning: "Ces contrôles de capture ne démontrent pas l'équivalence avec le protocole scientifique. Validation humaine obligatoire."
  };
}
