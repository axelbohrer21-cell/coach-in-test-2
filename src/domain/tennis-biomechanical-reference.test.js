import test from "node:test";
import assert from "node:assert/strict";
import {
  listBiomechanicalMeasures,
  getBiomechanicalMeasure,
  getBiomechanicalSources,
  compareWithPublishedMeasure,
  assessMeasurementCapture,
  TENNIS_BIOMECHANICAL_REFERENCE,
} from "./tennis-biomechanical-reference.js";

test("référentiel documenté avec sources", () => {
  assert.ok(TENNIS_BIOMECHANICAL_REFERENCE.measures.length >= 10);
  for (const measure of TENNIS_BIOMECHANICAL_REFERENCE.measures) {
    assert.ok(measure.source_ids.length > 0);
    assert.ok(getBiomechanicalSources(measure).length > 0);
  }
});

test("filtre les mesures par geste et phase", () => {
  assert.ok(listBiomechanicalMeasures({ stroke: "serve", phase: "loading" }).length >= 2);
});

test("retourne null pour un indicateur absent", () => {
  assert.equal(getBiomechanicalMeasure("invented_measure"), null);
});

test("bloque une comparaison sans compatibilité caméra/méthode", () => {
  const result = compareWithPublishedMeasure("serve_trophy_front_knee_flexion", 65, {
    unit: "deg",
    compatibleMethod: true,
    compatibleView: false,
  });
  assert.equal(result.status, "not_comparable");
});

test("autorise uniquement une comparaison descriptive si les conditions sont compatibles", () => {
  const result = compareWithPublishedMeasure("serve_trophy_front_knee_flexion", 65, {
    unit: "deg",
    compatibleMethod: true,
    compatibleView: true,
  });
  assert.equal(result.status, "descriptive_comparison_only");
  assert.equal(result.reference_mean, 64.5);
  assert.match(result.warning, /pas une norme individuelle/);
});

test("refuse les unités incompatibles", () => {
  const result = compareWithPublishedMeasure("serve_trophy_front_knee_flexion", 65, {
    unit: "m_per_s",
    compatibleMethod: true,
    compatibleView: true,
  });
  assert.equal(result.status, "not_comparable");
});

test("rejette une capture incomplète sans interpréter les données", () => {
  const result = assessMeasurementCapture("forehand_racket_velocity_impact_elite", {
    definitionMatched: true,
    coordinateSystemMatched: true,
    cameraCompatible: true,
    landmarksVisible: true,
    highSpeedCapture: false,
    timestampsSynchronized: true,
    racketTracked: false,
  });
  assert.equal(result.status, "rejected");
  assert.ok(result.reasons.includes("high_speed_capture_not_confirmed"));
  assert.ok(result.reasons.includes("racket_tracking_missing"));
});

test("exige une validation humaine même après les contrôles de capture", () => {
  const result = assessMeasurementCapture("serve_trophy_front_knee_flexion", {
    definitionMatched: true,
    coordinateSystemMatched: true,
    cameraCompatible: true,
    landmarksVisible: true,
  });
  assert.equal(result.status, "coach_review_required");
  assert.match(result.warning, /Validation humaine obligatoire/);
});

test("rejette les mesures inconnues", () => {
  assert.equal(assessMeasurementCapture("unknown").status, "rejected");
});
