import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VIDEO_DURATION_SECONDS, validateVideoDuration, validateVideoAnalysisWindow } from './video-constraints.js';

test('accepts a video at or below the 20-second limit', () => {
  assert.equal(MAX_VIDEO_DURATION_SECONDS, 20);
  assert.equal(validateVideoDuration(20), 20);
  assert.equal(validateVideoDuration(8.5), 8.5);
  assert.equal(validateVideoDuration(0.01), 0.01);
});

test('rejects videos longer than 20 seconds with a trimming instruction', () => {
  assert.throws(() => validateVideoDuration(20.01), /20 secondes/);
});

test('rejects missing, non-finite, zero and negative video durations', () => {
  for (const duration of [null, undefined, '', 0, -0.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => validateVideoDuration(duration), /durée/);
  }
});

test('accepts a selected analysis passage within the source video', () => {
  assert.deepEqual(validateVideoAnalysisWindow(2, 20, 20), { start: 2, end: 20, duration: 20 });
  assert.deepEqual(validateVideoAnalysisWindow(0, 1, 1), { start: 0, end: 1, duration: 1 });
});

test('rejects a passage outside the source video or shorter than one second', () => {
  assert.throws(() => validateVideoAnalysisWindow(0, 21, 20), /passage valide/);
  assert.throws(() => validateVideoAnalysisWindow(2, 2.5, 20), /passage valide/);
  assert.throws(() => validateVideoAnalysisWindow(-0.1, 1, 20), /passage valide/);
  assert.throws(() => validateVideoAnalysisWindow(1, 1, 20), /passage valide/);
  assert.throws(() => validateVideoAnalysisWindow(Number.NaN, 2, 20), /passage valide/);
  assert.throws(() => validateVideoAnalysisWindow(0, Number.POSITIVE_INFINITY, 20), /passage valide/);
});
