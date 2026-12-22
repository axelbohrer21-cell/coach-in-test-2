import test from "node:test";
import assert from "node:assert/strict";
import { segmentGesturePhases } from "./video-motion-segmentation.js";

function frame(timestamp, wristX, wristY = 0.5) {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
  landmarks[16] = { x: wristX, y: wristY, visibility: 0.99 };
  landmarks[14] = { x: wristX - 0.04, y: wristY + 0.03, visibility: 0.99 };
  landmarks[12] = { x: 0.5, y: 0.4, visibility: 0.99 };
  return { timestamp, tracking_status: "tracked", landmarks };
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

test("segmente avec un signal combiné poignet-coude-tronc-appuis et expose les limites", () => {
  const frames = Array.from({ length: 18 }, (_, i) => {
    const progress = i < 4 ? 0 : i < 10 ? (i - 3) / 6 : 1;
    const frame = {
      timestamp: i / 10,
      tracking_status: "tracked",
      landmarks: Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: .98 }))
    };
    frame.landmarks[11] = { x: .42, y: .35, visibility: .98 };
    frame.landmarks[12] = { x: .58, y: .35, visibility: .98 };
    frame.landmarks[23] = { x: .45, y: .58, visibility: .98 };
    frame.landmarks[24] = { x: .55, y: .58, visibility: .98 };
    frame.landmarks[14] = { x: .55 + progress * .18, y: .45 - progress * .12, visibility: .98 };
    frame.landmarks[16] = { x: .62 + progress * .25, y: .48 - progress * .2, visibility: .98 };
    frame.landmarks[25] = { x: .44, y: .72 - progress * .02, visibility: .98 };
    frame.landmarks[26] = { x: .56, y: .72 - progress * .02, visibility: .98 };
    return frame;
  });
  const result = segmentGesturePhases(frames);
  assert.equal(result.available, true);
  assert.equal(result.method, "multi_joint_2d_motion");
  assert.equal(result.impact_detection, "not_detected");
  assert.ok(result.motion_peak.components.includes("poignet dominant"));
  assert.ok(result.diagnostics.visibility_ratio > .8);
  assert.ok(result.phases.some(phase => phase.id === "acceleration_proxy"));
});

test("refuse de certifier des phases si la visibilité du corps est insuffisante", () => {
  const frames = Array.from({ length: 16 }, (_, i) => frame(i / 10, .2 + i * .02));
  for (const sample of frames) {
    sample.landmarks[11].visibility = .05;
    sample.landmarks[12].visibility = .05;
    sample.landmarks[23].visibility = .05;
    sample.landmarks[24].visibility = .05;
  }
  const result = segmentGesturePhases(frames);
  assert.equal(result.available, false);
  assert.equal(result.impact_detection, "not_detected");
});


test("ne relie pas deux vitesses de poignet à travers une image non suivie", () => {
  const xs = [0.2,0.2,0.21,0.25,0.34,0.48,0.62,0.7,0.73,0.74,0.74,0.74];
  const frames = xs.map((x, i) => frame(i / 10, x));
  frames[5] = { ...frames[5], tracking_status: "identity_uncertain" };
  const result = segmentGesturePhases(frames);
  assert.equal(result.available, false);
  assert.equal(result.impact_detection, "not_detected");
});

test("ne lisse pas une vitesse manquante en créant une observation intermédiaire", () => {
  const xs = [0.2,0.2,0.21,0.25,0.34,0.48,0.62,0.7,0.73,0.74,0.74,0.74];
  const frames = xs.map((x, i) => frame(i / 10, x));
  frames[5] = { ...frames[5], tracking_status: "lost" };
  const result = segmentGesturePhases(frames);
  assert.equal(result.available, false);
});


test("signale prudemment une inversion horizontale du bassin sans la présenter comme une mesure de vitesse", () => {
  const hipXs = Array.from({ length: 18 }, (_, i) =>
    i < 9 ? .45 + i * .018 : .45 + (17 - i) * .018
  );
  const frames = Array.from({ length: 18 }, (_, i) => {
    const progress = i < 4 ? 0 : i < 10 ? (i - 3) / 6 : 1;
    const sample = frame(i / 10, .2 + Math.min(i, 10) * .055);
    sample.landmarks[11] = { x: .42, y: .35, visibility: .99 };
    sample.landmarks[12] = { x: .58, y: .35, visibility: .99 };
    sample.landmarks[23] = { x: hipXs[i] - .05, y: .58, visibility: .99 };
    sample.landmarks[24] = { x: hipXs[i] + .05, y: .58, visibility: .99 };
    sample.landmarks[14] = { x: .55 + progress * .18, y: .45 - progress * .12, visibility: .99 };
    sample.landmarks[25] = { x: .44, y: .72 - progress * .02, visibility: .99 };
    sample.landmarks[26] = { x: .56, y: .72 - progress * .02, visibility: .99 };
    return sample;
  });
  const result = segmentGesturePhases(frames);
  assert.equal(result.available, true);
  assert.ok(result.direction_changes_2d.length >= 1);
  assert.equal(result.direction_changes_2d[0].confidence, "faible");
  assert.match(result.direction_changes_2d[0].basis, /Inversion du déplacement horizontal apparent/);
});
