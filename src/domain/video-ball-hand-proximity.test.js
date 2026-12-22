import test from "node:test";
import assert from "node:assert/strict";
import { detectBallNearHandCandidates } from "./video-ball-hand-proximity.js";

function pose(timestamp, wristX = .5, visibility = .95) {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: .95 }));
  landmarks[16] = { x: wristX, y: .5, visibility };
  landmarks[15] = { x: .2, y: .5, visibility: .95 };
  return { timestamp, landmarks };
}
const ballTrack = observations => ({ observations });

test("returns only a proximity candidate when a detected ball is near the dominant wrist", () => {
  const result = detectBallNearHandCandidates([pose(1, .52)], ballTrack([
    { timestamp_ms: 1000, x: .53, y: .5, confidence: .9, status: "detected" }
  ]));
  assert.equal(result.status, "proximity_candidates_available");
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].status, "proximity_candidate");
  assert.equal(result.events[0].confirmation, "coach_visual_review_required");
  assert.equal(result.confirmed_count, 0);
  assert.ok(result.events[0].not_established.includes("contact physique balle-raquette"));
});

test("does not create proximity when ball and wrist are spatially separated", () => {
  const result = detectBallNearHandCandidates([pose(1, .9)], ballTrack([
    { timestamp_ms: 1000, x: .1, y: .1, confidence: .9, status: "detected" }
  ]));
  assert.equal(result.events.length, 0);
  assert.ok(result.rejected.some(item => item.reason === "ball_not_near_dominant_hand"));
});

test("rejects unsynchronized ball and pose observations", () => {
  const result = detectBallNearHandCandidates([pose(1)], ballTrack([
    { timestamp_ms: 1200, x: .5, y: .5, confidence: .9, status: "detected" }
  ]), { maxTimestampDeltaMs: 50 });
  assert.equal(result.events.length, 0);
  assert.ok(result.rejected.some(item => item.reason === "no_synchronized_pose_sample"));
});

test("does not infer proximity when the dominant wrist is not visible", () => {
  const result = detectBallNearHandCandidates([pose(1, .5, .2)], ballTrack([
    { timestamp_ms: 1000, x: .5, y: .5, confidence: .9, status: "detected" }
  ]));
  assert.equal(result.events.length, 0);
  assert.ok(result.rejected.some(item => item.reason === "dominant_wrist_not_visible"));
});

test("ignores missing and low-confidence ball detections", () => {
  const result = detectBallNearHandCandidates([pose(1)], ballTrack([
    { timestamp_ms: 1000, x: .5, y: .5, confidence: .1, status: "detected" },
    { timestamp_ms: 1100, x: null, y: null, confidence: 0, status: "not_observable" }
  ]));
  assert.equal(result.events.length, 0);
  assert.equal(result.confirmed_count, 0);
});

test("supports left-handed wrist selection", () => {
  const result = detectBallNearHandCandidates([pose(1)], ballTrack([
    { timestamp_ms: 1000, x: .2, y: .5, confidence: .9, status: "detected" }
  ]), { handedness: "left" });
  assert.equal(result.events.length, 1);
});

test("rejects invalid proximity parameters", () => {
  assert.throws(() => detectBallNearHandCandidates([], ballTrack([]), { maxDistanceImageRatio: 0 }), /invalides/);
});
