import test from 'node:test';
import assert from 'node:assert/strict';
import { getPoseCadencePlan, selectPoseCadenceProfile } from './video-pose-cadence.js';

test('30 fps default plan schedules up to 600 real inference attempts for a 20 second clip', () => {
  const plan = getPoseCadencePlan(20);
  assert.equal(plan.valid, true);
  assert.equal(plan.target_fps, 30);
  assert.equal(plan.expected_samples, 600);
  assert.equal(plan.interval_ms, 1000/30);
  assert.equal(plan.sample_timestamps_ms.length, 600);
});

test('cadence plan supports 50, 30 and 24 fps profiles', () => {
  assert.equal(getPoseCadencePlan(10, 50).expected_samples, 500);
  assert.equal(getPoseCadencePlan(10, 30).expected_samples, 300);
  assert.equal(getPoseCadencePlan(10, 24).expected_samples, 240);
});

test('cadence plan rejects durations outside the supported analysis window', () => {
  assert.equal(getPoseCadencePlan(.9, 50).valid, false);
  assert.equal(getPoseCadencePlan(20.1, 50).valid, false);
  assert.equal(getPoseCadencePlan(5, 60).reason, 'unsupported_cadence');
});

test('cadence degradation requires sustained performance pressure', () => {
  assert.deepEqual(selectPoseCadenceProfile({ effectiveFps: 35, queueDepth: 0, currentFps: 50, sustainedWindows: 1 }), {
    target_fps: 50, changed: false, reason: 'confirm_with_next_window'
  });
  assert.deepEqual(selectPoseCadenceProfile({ effectiveFps: 35, queueDepth: 0, currentFps: 50, sustainedWindows: 2 }), {
    target_fps: 30, changed: true, reason: 'device_budget_exceeded'
  });
});

test('cadence does not degrade when performance stays within budget', () => {
  assert.equal(selectPoseCadenceProfile({ effectiveFps: 49, queueDepth: 0, currentFps: 50 }).target_fps, 50);
});

test('cadence stops degrading at the 24 fps floor', () => {
  assert.equal(selectPoseCadenceProfile({ effectiveFps: 10, queueDepth: 5, currentFps: 24, sustainedWindows: 3 }).target_fps, 24);
});
