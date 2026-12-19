import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateFrameDuration } from './video-frame-timing.js';

test('estimates frame duration from presented video-frame intervals',()=>{
  assert.equal(estimateFrameDuration([1/60,1/60,1/60,1/60]),Number((1/60).toFixed(6)));
});
test('uses the fallback until enough valid frame intervals are available',()=>{
  assert.equal(estimateFrameDuration([1/30,1/30]),1/30);
});
test('ignores invalid and implausible intervals when estimating cadence',()=>{
  assert.equal(estimateFrameDuration([0,-1,1,1/25,1/25,1/25]),Number((1/25).toFixed(6)));
});
