import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVideoPose } from './video-pose-normalization.js';

const landmarks = Array.from({length:35},(_,i)=>({x:i/35,y:.5,z:.1,visibility:.8}));

function frame(timestamp, visibility=.8, extra={}) {
  return {
    timestamp, visibility, landmarks,
    joint_angles:{left_knee:120,right_knee:118,left_elbow:90,ignored_angle:999},
    frame_metrics:{shoulder_tilt_deg:4,unknown_metric:999},
    foot_spacing_image_ratio:.42,
    ...extra
  };
}

test('normalizes and sorts frames with the Edge field contract',()=>{
  const result=normalizeVideoPose({
    available:true,
    frames:[frame(1),frame(.5)],
    summary:{samples_requested:4,analysis_start_seconds:0,analysis_end_seconds:1,sample_rate_hz:2}
  });
  assert.equal(result.available,true);
  assert.deepEqual(result.frames.map(item=>item.timestamp),[.5,1]);
  assert.equal(result.frames[0].landmarks.length,33);
  assert.equal(result.frames[0].joint_angles.left_knee,120);
  assert.equal(result.frames[0].joint_angles.left_hip,null);
  assert.equal(result.frames[0].joint_angles.ignored_angle,undefined);
  assert.equal(result.frames[0].frame_metrics.shoulder_tilt_deg,4);
  assert.equal(result.frames[0].frame_metrics.unknown_metric,undefined);
  assert.equal(result.summary.frames_detected,2);
  assert.equal(result.summary.samples_requested,4);
  assert.equal(result.summary.detection_coverage,.5);
  assert.equal(result.summary.best_frame_timestamp,.5);
});

test('rejects frames without all 33 landmarks and bounds the frame count',()=>{
  const short={...frame(0),landmarks:landmarks.slice(0,32)};
  const result=normalizeVideoPose({available:true,frames:[short,...Array.from({length:125},(_,i)=>frame(i+1))]});
  assert.equal(result.frames.length,119);
  assert.equal(result.available,true);
});

test('clamps visibility and coordinates defaults, and rejects invalid overlays',()=>{
  const input=frame(-2,1.8,{landmarks:[{x:2,y:-1,z:0,visibility:2},...landmarks.slice(1,33)],overlay_data_url:'data:image/png;base64,AAAA'});
  const result=normalizeVideoPose({available:true,frames:[input]});
  assert.equal(result.frames[0].timestamp,0);
  assert.equal(result.frames[0].visibility,1);
  assert.equal(result.frames[0].landmarks[0].visibility,1);
  assert.equal(result.frames[0].overlay_data_url,null);
});

test('preserves the historical Edge frame-overlay selection and validates root overlay type',()=>{
  const low='data:image/jpeg;base64,AAAA';
  const high='data:image/jpeg;base64,BBBB';
  const result=normalizeVideoPose({available:true,frames:[frame(0,.5,{overlay_data_url:low}),frame(1,.9,{overlay_data_url:high})]});
  // Edge legacy reducer retains the first valid frame overlay; preserve this behavior for parity.\n  assert.equal(result.overlay_data_url,low);
  const root=normalizeVideoPose({available:true,overlay_data_url:'data:image/jpeg;base64,ROOT',frames:[frame(0)]});
  assert.equal(root.overlay_data_url,'data:image/jpeg;base64,ROOT');
});

test('returns the historical unavailable shape and sanitized reason',()=>{
  const result=normalizeVideoPose({available:false,reason:'  mauvais\u0000 cadrage  '});
  assert.deepEqual(result,{available:false,reason:'mauvais cadrage',frames:[],summary:{frames_detected:0,mean_visibility:0}});
});

test('preserves metrics and calibration objects without mutating input',()=>{
  const metrics={custom:{mean:12,valid_samples:8}};
  const calibration={court:'test'};
  const input={available:true,frames:[frame(0)],summary:{metrics},calibration};
  const result=normalizeVideoPose(input);
  assert.deepEqual(result.summary.metrics,metrics);
  assert.deepEqual(result.calibration,calibration);
  assert.equal(input.frames[0].timestamp,0);
});
