import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVideoPose } from './video-pose-normalization.js';
import { segmentTennisPhases } from './video-segmentation.js';
import { syntheticVideoFixtures } from './video-analysis-synthetic-fixtures.js';

test('synthetic forehand normalizes and proposes coach-reviewable phases', () => {
  const fixture = syntheticVideoFixtures.forehand;
  const normalized = normalizeVideoPose({
    available: true,
    frames: fixture.frames,
    summary: { samples_requested: 30 }
  });
  assert.equal(normalized.available, true);
  assert.equal(normalized.frames.length, 30);
  const segmentation = segmentTennisPhases(normalized.frames, { strokeType: fixture.strokeType });
  assert.equal(segmentation.available, true);
  assert.equal(segmentation.stroke_type, 'forehand');
  assert.ok(segmentation.segments.length >= 2);
  assert.ok(segmentation.segments.every(segment => segment.coach_validation_required));
});

test('synthetic serve uses service vocabulary and remains a proposal', () => {
  const fixture = syntheticVideoFixtures.serve;
  const normalized = normalizeVideoPose({ available: true, frames: fixture.frames });
  const result = segmentTennisPhases(normalized.frames, { strokeType: fixture.strokeType });
  assert.equal(result.available, true);
  assert.equal(result.segments[0].label, 'Préparation et lancer');
  assert.equal(result.segments.every(segment => segment.status === 'to_review'), true);
});

test('synthetic low-visibility detection is rejected by phase segmentation', () => {
  const fixture = syntheticVideoFixtures.lowVisibility;
  const normalized = normalizeVideoPose({ available: true, frames: fixture.frames });
  const result = segmentTennisPhases(normalized.frames, { strokeType: fixture.strokeType });
  assert.equal(result.available, false);
  assert.equal(result.confidence, 'très faible');
  assert.deepEqual(result.segments, []);
});

test('synthetic stationary player does not produce fabricated tennis phases', () => {
  const fixture = syntheticVideoFixtures.stationary;
  const normalized = normalizeVideoPose({ available: true, frames: fixture.frames });
  const result = segmentTennisPhases(normalized.frames, { strokeType: fixture.strokeType });
  assert.equal(result.available, false);
  assert.deepEqual(result.segments, []);
});
