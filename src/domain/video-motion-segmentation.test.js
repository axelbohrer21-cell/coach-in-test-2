import test from "node:test";
import assert from "node:assert/strict";
import { segmentGesturePhases } from "./video-motion-segmentation.js";

function frame(timestamp, wristX, wristY = 0.5) {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
  landmarks[16] = { x: wristX, y: wristY, visibility: 0.99 };
  landmarks[14] = { x: wristX - 0.04, y: wristY + 0.03, visibility: 0.99 };
  landmarks[12] = { x: 0.5, y: 0.4, visibility: 0.99 };
  return { timestamp, landmarks };
}

test("segmente un mouvement de bras et conserve un statut de proxy", () => {
  const xs = [0.2,0.2,0.21,0.25,0.34,0.48,0.62,0.7,0.73,0.74,0.74,0.74];
  const frames = xs.map((x, i) => frame(i / 10, x));
  const result = segmentGesturePhases(frames);
  assert.equal(result.available, true);
  assert.ok(result.phases.some(phase => phase.id === "acceleration_proxy"));
  assert.equal(result.impact_detection, "not_detected");
  assert.ok(result.phases.every(phase => phase.start_seconds <= phase.end_seconds));
});

test("refuse les séquences trop courtes ou sans mouvement exploitable", () => {
  assert.equal(segmentGesturePhases([frame(0, .2), frame(.1, .2)]).available, false);
  const still = Array.from({ length: 12 }, (_, i) => frame(i / 10, .4));
  assert.equal(segmentGesturePhases(still).available, false);
});

test("tolère des points masqués sans inventer de phases", () => {
  const frames = Array.from({ length: 12 }, (_, i) => frame(i / 10, .2 + Math.min(i, 6) * .07));
  for (let i = 0; i < frames.length; i += 1) frames[i].landmarks[16].visibility = 0.1;
  assert.equal(segmentGesturePhases(frames).available, false);
});
