import test from "node:test";
import assert from "node:assert/strict";
import { TENNIS_BIOMECHANICAL_REFERENCE, listBiomechanicalMeasures, getBiomechanicalMeasure, getBiomechanicalSources, compareWithPublishedMeasure, assessMeasurementCapture } from "./tennis-biomechanical-reference.js";

const measures = TENNIS_BIOMECHANICAL_REFERENCE.measures;
const completeCapture = { definitionMatched:true, coordinateSystemMatched:true, cameraCompatible:true, landmarksVisible:true, spatialCalibration:true, highSpeedCapture:true, timestampsSynchronized:true, racketTracked:true, ballRacketContactVerified:true };

test("chaque mesure a un identifiant unique, une unité et une source résolue", () => {
  const ids = new Set();
  for (const m of measures) {
    assert.ok(m.id && !ids.has(m.id), m.id); ids.add(m.id);
    assert.ok(m.stroke && m.phase && m.unit, m.id);
    assert.ok(m.source_ids?.length, m.id);
    assert.equal(getBiomechanicalSources(m).length, m.source_ids.length, m.id);
    if (m.mean === null) assert.equal(m.status, "published_observed_range", m.id);
  }
});

test("chaque geste du référentiel retourne uniquement ses propres mesures", () => {
  for (const stroke of new Set(measures.map(m => m.stroke))) {
    const listed = listBiomechanicalMeasures({ stroke });
    assert.ok(listed.length, stroke);
    assert.ok(listed.every(m => m.stroke === stroke), stroke);
  }
});

test("chaque mesure refuse une capture non documentée et impose une revue coach si les portes passent", () => {
  for (const m of measures) {
    assert.equal(assessMeasurementCapture(m.id, {}).status, "rejected", m.id);
    assert.equal(assessMeasurementCapture(m.id, completeCapture).status, "coach_review_required", m.id);
  }
});

test("chaque mesure refuse unité, méthode ou caméra incompatibles", () => {
  for (const m of measures) {
    assert.equal(compareWithPublishedMeasure(m.id, 1, {unit:"wrong", compatibleMethod:true, compatibleView:true}).status, "not_comparable", m.id);
    assert.equal(compareWithPublishedMeasure(m.id, 1, {unit:m.unit, compatibleMethod:false, compatibleView:true}).status, "not_comparable", m.id);
    assert.equal(compareWithPublishedMeasure(m.id, 1, {unit:m.unit, compatibleMethod:true, compatibleView:false}).status, "not_comparable", m.id);
  }
});

test("une moyenne de groupe reste une comparaison descriptive et jamais une norme individuelle", () => {
  for (const m of measures.filter(x => Number.isFinite(x.mean))) {
    const result = compareWithPublishedMeasure(m.id, m.mean, {unit:m.unit, compatibleMethod:true, compatibleView:true});
    assert.equal(result.status, "descriptive_comparison_only", m.id);
    assert.equal(result.difference_from_mean, 0, m.id);
    assert.match(result.warning, /pas une norme individuelle/i);
  }
});

test("toutes les mesures sont accessibles par identifiant et une mesure inconnue est rejetée", () => {
  for (const m of measures) assert.equal(getBiomechanicalMeasure(m.id).id, m.id);
  assert.equal(assessMeasurementCapture("unknown_measure", {}).status, "rejected");
});
