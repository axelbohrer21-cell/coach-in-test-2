import test from 'node:test';
import assert from 'node:assert/strict';
import { videoSyncCorrection, videoSyncPlaybackAction } from './video-compare.js';

test('corrects only meaningful timestamp drift',()=>{
 assert.equal(videoSyncCorrection(2,2.05),null);
 assert.equal(videoSyncCorrection(2,2.5),2);
 assert.equal(videoSyncCorrection(-1,2),null);
});
test('mirrors play and pause only when target differs',()=>{
 assert.equal(videoSyncPlaybackAction('play',true),'play');
 assert.equal(videoSyncPlaybackAction('play',false),null);
 assert.equal(videoSyncPlaybackAction('pause',false),'pause');
 assert.equal(videoSyncPlaybackAction('pause',true),null);
});

import { estimateFrameDuration } from './video-compare.js';

test('estimates frame duration from presented video-frame intervals',()=>{
  assert.equal(estimateFrameDuration([1/60,1/60,1/60,1/60]),Number((1/60).toFixed(6)));
});
test('uses the fallback until enough valid frame intervals are available',()=>{
  assert.equal(estimateFrameDuration([1/30,1/30]),1/30);
});
test('ignores invalid and implausible intervals when estimating cadence',()=>{
  assert.equal(estimateFrameDuration([0,-1,1,1/25,1/25,1/25]),Number((1/25).toFixed(6)));
});

