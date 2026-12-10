import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentTennisPhases } from './video-segmentation.js';

function sampleFrames({count=30,movementStart=6,peakAt=15,visibility=1}={}) {
  return Array.from({length:count},(_,index)=>{
    const phase=index<movementStart?0:index<=peakAt?(index-movementStart)*.012:(peakAt-movementStart)*.012-Math.max(0,index-peakAt)*.009;
    const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility}));
    for(const id of [11,12,23,24]){landmarks[id]={x:.45+phase,y:.35+phase*.2,visibility};}
    for(const id of [15,16]){landmarks[id]={x:.35+phase*2,y:.4-phase,visibility};}
    for(const id of [27,28]){landmarks[id]={x:.45+phase*.5,y:.85,visibility};}
    return {timestamp:index/10,visibility,landmarks};
  });
}

test('proposes ordered timestamped phases for a forehand from local pose motion',()=>{
  const result=segmentTennisPhases(sampleFrames(),{strokeType:'forehand'});
  assert.equal(result.available,true);
  assert.equal(result.segments.length>=2,true);
  assert.equal(result.segments[0].label,'Préparation');
  assert.equal(result.segments.every(segment=>segment.status==='to_review'&&segment.coach_validation_required),true);
  assert.equal(result.segments.every(segment=>segment.end_seconds>=segment.start_seconds),true);
  assert.match(result.warning,/ne sont pas certifiés/);
});

test('uses the service phase vocabulary when the selected stroke is service',()=>{
  const result=segmentTennisPhases(sampleFrames(),{strokeType:'serve'});
  assert.equal(result.stroke_type,'serve');
  assert.equal(result.segments[0].label,'Préparation et lancer');
});

test('returns a clear unavailable result with very low confidence when there are too few frames',()=>{
  const result=segmentTennisPhases(sampleFrames({count:4}));
  assert.equal(result.available,false);
  assert.match(result.reason,/cinq échantillons/);
  assert.equal(result.confidence,'très faible');
  assert.deepEqual(result.segments,[]);
});

test('does not claim high confidence from sparse or poorly visible frames',()=>{
  const result=segmentTennisPhases(sampleFrames({count:8,visibility:.3}));
  assert.equal(result.confidence,'très faible');
  assert.equal(result.available,false);
  assert.deepEqual(result.segments,[]);
});

test('keeps output deterministic and sorted by source timestamps',()=>{
  const frames=sampleFrames().reverse();
  const result=segmentTennisPhases(frames);
  assert.equal(result.motion[0].timestamp,0);
  assert.equal(result.motion.at(-1).timestamp,2.9);
});


test('returns unavailable for null, malformed and incomplete frame arrays',()=>{
  for (const frames of [null,undefined,'bad',[],[null,1,{},...sampleFrames({count:3})]]) {
    const result=segmentTennisPhases(frames);
    assert.equal(result.available,false);
    assert.deepEqual(result.segments,[]);
    assert.equal(result.confidence,'très faible');
  }
});

test('ignores invalid timestamps and remains deterministic with duplicate timestamps',()=>{
  const frames=sampleFrames().map((frame,index)=>({...frame,timestamp:index===4?NaN:index===5?0.5:frame.timestamp}));
  const result=segmentTennisPhases(frames);
  assert.equal(result.available,true);
  assert.equal(result.motion.every(item=>Number.isFinite(item.timestamp)),true);
  assert.equal(result.segments.every(segment=>segment.end_seconds>=segment.start_seconds),true);
});

test('does not fabricate phases when all timestamps collapse to one instant',()=>{
  const frames=sampleFrames().map(frame=>({...frame,timestamp:1}));
  const result=segmentTennisPhases(frames);
  assert.equal(result.available,false);
  assert.deepEqual(result.segments,[]);
});

test('does not create phases when all relevant landmarks are missing or invisible',()=>{
  const frames=sampleFrames().map(frame=>({
    ...frame,
    landmarks:frame.landmarks.map(point=>({...point,visibility:0}))
  }));
  const result=segmentTennisPhases(frames);
  assert.equal(result.available,false);
  assert.deepEqual(result.segments,[]);
});
