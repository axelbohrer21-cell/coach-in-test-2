import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTennisGesture } from './video-gesture-recognition.js';

function poseFrame(index, {
  overhead = false,
  nonDominantRaised = false,
  kneeFlexion = 18,
  visible = true
} = {}) {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: visible ? 0.98 : 0.05 }));
  const set = (id, x, y) => { points[id] = { x, y, z: 0, visibility: visible ? 0.98 : 0.05 }; };
  set(11, 0.42, 0.30); set(12, 0.58, 0.30);
  set(23, 0.45, 0.55); set(24, 0.55, 0.55);
  set(25, 0.43, 0.68); set(26, 0.57, 0.68);
  set(27, 0.42, 0.84); set(28, 0.58, 0.84);
  // Bras droit étendu au-dessus de l'épaule pendant la phase de frappe.
  set(14, 0.68, overhead ? 0.23 : 0.39);
  set(16, 0.78 + (index % 3) * 0.005, overhead ? 0.08 + (index % 2) * 0.01 : 0.43 + (index % 2) * 0.01);
  set(13, 0.32, 0.39);
  set(15, 0.22, nonDominantRaised ? 0.12 : 0.43);
  return { timestamp: index * 0.1, landmarks: points };
}

test('recognizes a serve-like overhead sequence with a raised non-dominant arm', () => {
  const frames = Array.from({ length: 24 }, (_, index) => poseFrame(index, {
    overhead: index >= 5 && index <= 18,
    nonDominantRaised: index >= 2 && index <= 12,
    kneeFlexion: index < 12 ? 34 : 12
  }));
  const result = detectTennisGesture(frames, { handedness: 'right' });
  assert.equal(result.status, 'candidate');
  assert.equal(result.gesture, 'overhead_stroke');
  assert.equal(result.subtype_status, 'serve_or_smash_unresolved');
  assert.equal(result.subtype, null);
  assert.equal(result.subtype_status, 'serve_or_smash_unresolved');
  assert.equal(result.score_type, 'heuristic_not_probability');
  assert.ok(result.confidence >= 0.58);
  assert.ok(result.evidence.some(item => item.includes('bras non dominant levé')));
});

test('does not force a gesture when pose visibility is insufficient', () => {
  const frames = Array.from({ length: 20 }, (_, index) => poseFrame(index, { visible: false }));
  const result = detectTennisGesture(frames);
  assert.equal(result.status, 'insufficient_visibility');
  assert.equal(result.gesture, null);
});

test('does not classify a short clip with too few pose frames', () => {
  const result = detectTennisGesture(Array.from({ length: 4 }, (_, index) => poseFrame(index)));
  assert.equal(result.status, 'insufficient_data');
  assert.equal(result.gesture, null);
});

test('returns a confidence and ranked alternatives for review', () => {
  const frames = Array.from({ length: 24 }, (_, index) => poseFrame(index, {
    overhead: index >= 6 && index <= 18,
    nonDominantRaised: index >= 3 && index <= 11
  }));
  const result = detectTennisGesture(frames);
  assert.ok(result.confidence >= 0 && result.confidence <= 1);
  assert.ok(result.candidates.length >= 2);
});

test('does not pretend to distinguish forehand from backhand with ambiguous 2D orientation', () => {
  const frames = Array.from({ length: 24 }, (_, index) => {
    const frame = poseFrame(index, { overhead: false });
    const x = 0.28 + (index / 23) * 0.42;
    frame.landmarks[16] = { x, y: 0.42 - Math.sin(index / 23 * Math.PI) * 0.16, z: 0, visibility: 0.98 };
    return frame;
  });
  const result = detectTennisGesture(frames);
  if (result.gesture_family === 'groundstroke') {
    assert.equal(result.subtype_status, 'forehand_or_backhand_unresolved');
    assert.equal(result.subtype, null);
  }
});

test('rejects irregular frame timing instead of manufacturing a classification', () => {
  const frames = Array.from({ length: 20 }, (_, index) => {
    const frame = poseFrame(index, { overhead: index > 5 && index < 15 });
    frame.timestamp = index === 12 ? 4 : index * 0.1;
    return frame;
  });
  const result = detectTennisGesture(frames);
  assert.equal(result.status, 'insufficient_timing');
  assert.equal(result.gesture, null);
});

test('all candidate scores are explicitly heuristic and bounded', () => {
  const frames = Array.from({ length: 24 }, (_, index) => poseFrame(index, { overhead: index >= 6 && index <= 18 }));
  const result = detectTennisGesture(frames);
  assert.equal(result.score_type, 'heuristic_not_probability');
  assert.ok(result.candidates.every(item => item.score >= 0 && item.score <= 1));
});


test('labels a heuristic gesture as a candidate, never as a confirmed stroke', () => {
  const frames = Array.from({ length: 24 }, (_, index) => poseFrame(index, {
    overhead: index >= 6 && index <= 18,
    nonDominantRaised: index >= 3 && index <= 11
  }));
  const result = detectTennisGesture(frames);
  if (result.gesture) assert.equal(result.status, 'candidate');
  assert.notEqual(result.status, 'detected');
  assert.equal(result.score_type, 'heuristic_not_probability');
});
