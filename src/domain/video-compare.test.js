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

import { videoMetricComparisonCompatibility } from './video-compare.js';

const comparableVideoContext={
  camera_view:'side',
  handedness:'right',
  criterion_id:'serve-toss',
  criterion_label:'Lancer latéral prononcé',
  subtheme:'Lancer'
};
test('allows metric comparison only for matching capture and technical context',()=>{
  assert.deepEqual(videoMetricComparisonCompatibility(comparableVideoContext,{...comparableVideoContext},8,8.5),{compatible:true,reason:''});
});
test('blocks metric comparison across different or unknown camera views',()=>{
  const different=videoMetricComparisonCompatibility(comparableVideoContext,{...comparableVideoContext,camera_view:'front'},8,8);
  assert.equal(different.compatible,false);
  assert.match(different.reason,/Angle de caméra/);
  const unknown=videoMetricComparisonCompatibility({...comparableVideoContext,camera_view:'unknown'},comparableVideoContext,8,8);
  assert.equal(unknown.compatible,false);
});
test('blocks metric comparison when player handedness differs or is missing',()=>{
  const different=videoMetricComparisonCompatibility(comparableVideoContext,{...comparableVideoContext,handedness:'left'},8,8);
  assert.equal(different.compatible,false);
  assert.match(different.reason,/Latéralité/);
});
test('blocks metric comparison for a different criterion, subtheme or duration',()=>{
  assert.equal(videoMetricComparisonCompatibility(comparableVideoContext,{...comparableVideoContext,criterion_id:'different',criterion_label:'Autre'},8,8).compatible,false);
  assert.equal(videoMetricComparisonCompatibility(comparableVideoContext,{...comparableVideoContext,subtheme:'Contact'},8,8).compatible,false);
  assert.equal(videoMetricComparisonCompatibility(comparableVideoContext,{...comparableVideoContext},8,12).compatible,false);
});
