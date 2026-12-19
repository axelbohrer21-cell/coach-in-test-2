import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VIDEO_DURATION_SECONDS, validateVideoDuration, validateVideoAnalysisWindow } from './video-constraints.js';

test('accepts a video at or below the 20-second limit', () => {
  assert.equal(MAX_VIDEO_DURATION_SECONDS, 20);
  assert.equal(validateVideoDuration(20), 20);
  assert.equal(validateVideoDuration(8.5), 8.5);
});

test('rejects videos longer than 20 seconds with a trimming instruction', () => {
  assert.throws(() => validateVideoDuration(20.01), /20 secondes/);
});

test('rejects invalid and zero video durations', () => {
  assert.throws(() => validateVideoDuration(0), /durée/);
  assert.throws(() => validateVideoDuration(Number.NaN), /durée/);
});

test('accepts a selected analysis passage within the source video', () => {
  assert.deepEqual(validateVideoAnalysisWindow(2, 20, 20), { start: 2, end: 20, duration: 20 });
});

test('rejects a passage outside the source video or shorter than one second', () => {
  assert.throws(() => validateVideoAnalysisWindow(0, 21, 20), /passage valide/);
  assert.throws(() => validateVideoAnalysisWindow(2, 2.5, 20), /passage valide/);
});
