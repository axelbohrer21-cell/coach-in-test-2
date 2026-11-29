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
