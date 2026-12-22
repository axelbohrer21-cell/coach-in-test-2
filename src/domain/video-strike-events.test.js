import test from "node:test";
import assert from "node:assert/strict";
import { detectStrikeCandidates } from "./video-strike-events.js";

function frame(index, wristX, elbowY = 0.42, timestamp = index * 0.1) {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.98 }));
  const set = (id, x, y) => { landmarks[id] = { x, y, visibility: 0.98 }; };
  set(11, 0.42, 0.30); set(12, 0.58, 0.30);
  set(14, 0.56, elbowY); set(16, wristX, 0.43);
  return { timestamp, landmarks };
}

test("returns only a strike candidate for a fast multi-joint arm sequence", () => {
  const x = [0.55, 0.56, 0.58, 0.62, 0.76, 0.91, 0.97, 0.99, 1.00, 1.00, 1.00];
  const frames = x.map((value, index) => frame(index, value, index < 5 ? 0.42 : 0.36));
  const result = detectStrikeCandidates(frames);
  assert.equal(result.status, "candidates_available");
  assert.ok(result.events.length >= 1);
  assert.ok(result.events.every(event => event.status === "candidate" && event.confirmation === "coach_required"));
  assert.equal(result.probable_count, 0);
  assert.equal(result.confirmed_count, 0);
  assert.equal(result.score_type, "heuristic_not_probability");
});

test("does not call steady arm movement a strike candidate", () => {
  const frames = Array.from({ length: 16 }, (_, index) => frame(index, 0.55 + index * 0.002, 0.42));
  const result = detectStrikeCandidates(frames);
  assert.equal(result.events.length, 0);
  assert.equal(result.status, "no_candidate");
});

test("rejects candidates across a temporal tracking gap", () => {
  const x = [0.55, 0.56, 0.58, 0.62, 0.76, 0.91, 0.97, 0.99, 1.00, 1.00, 1.00];
  const frames = x.map((value, index) => frame(index, value, index < 5 ? 0.42 : 0.36, index === 5 ? 1.4 : index * 0.1));
  const result = detectStrikeCandidates(frames);
  assert.ok(result.rejected.some(item => item.reason === "temporal_gap_or_invalid_timestamp"));
  assert.equal(result.confirmed_count, 0);
});

test("does not infer a candidate from wrist speed without elbow dynamics", () => {
  const x = [0.55, 0.56, 0.58, 0.62, 0.76, 0.91, 0.97, 0.99, 1.00, 1.00, 1.00];
  const frames = x.map((value, index) => frame(index, value, 0.42));
  const result = detectStrikeCandidates(frames);
  assert.equal(result.events.length, 0);
  assert.ok(result.rejected.some(item => item.reason === "no_supporting_elbow_dynamics"));
});

test("reports insufficient tracking instead of manufacturing events", () => {
  const result = detectStrikeCandidates([frame(0, 0.5), frame(1, 0.6)]);
  assert.equal(result.status, "insufficient_data");
  assert.deepEqual(result.events, []);
});
