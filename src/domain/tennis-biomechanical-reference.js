import reference from "../data/tennis-biomechanical-reference.json";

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
