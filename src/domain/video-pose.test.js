import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPlaybackJointAngles, selectObservedPoseFrameForPlayback, calculateAngle2D, scaledVideoDimensions, calculateFrameMetrics, summarizeFrameMetrics, segmentTargetedKeyframesByTime, segmentTargetedKeyframesByKinematics, shouldRenderPoseOverlay, classifyPoseJointTracking, classifyPoseIdentityTrackingStatus } from './video-pose.js';

test('masque le squelette si le suivi est incertain ou perdu',()=>{
  assert.equal(shouldRenderPoseOverlay(0.64),false);
  assert.equal(shouldRenderPoseOverlay(0.39),false);
  assert.equal(shouldRenderPoseOverlay(0),false);
  assert.equal(shouldRenderPoseOverlay(Number.NaN),false);
  assert.equal(shouldRenderPoseOverlay(0.65),true);
  assert.equal(shouldRenderPoseOverlay(0.92),true);
});

test('calculateAngle2D returns a right angle for perpendicular segments',()=>{
  const point=(x,y)=>({x,y,visibility:1});
  assert.equal(calculateAngle2D(point(0,0),point(1,0),point(1,1)),90);
});
test('calculateAngle2D returns null when a required landmark is not visible',()=>{
  const point=(x,y,visibility=1)=>({x,y,visibility});
  assert.equal(calculateAngle2D(point(0,0),point(1,0,.1),point(1,1)),null);
});
test('calculateAngle2D rejects out-of-frame and non-finite landmarks',()=>{
  const point=(x,y,visibility=1)=>({x,y,visibility});
  assert.equal(calculateAngle2D(point(-0.02,.2),point(.4,.4),point(.6,.7)),null);
  assert.equal(calculateAngle2D(point(.2,.2),point(.4,.4),point(Number.NaN,.7)),null);
});
test('joint tracking marks out-of-frame landmarks as lost even with high visibility',()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
  points[15]={x:1.2,y:.4,visibility:1};
  const tracked=classifyPoseJointTracking(points);
  assert.equal(tracked[15].status,'lost');
  assert.equal(tracked[14].status,'tracked');
});
test('calculateAngle2D returns null for a zero-length segment',()=>{
  const point=(x,y)=>({x,y,visibility:1});
  assert.equal(calculateAngle2D(point(1,1),point(1,1),point(2,2)),null);
});
test('calculateAngle2D rejects landmarks below the 0.45 visibility threshold',()=>{
  const point=(x,y,visibility=1)=>({x,y,visibility});
  assert.equal(calculateAngle2D(point(0,0),point(1,0,.44),point(1,1)),null);
});

test('scaledVideoDimensions preserves aspect ratio and caps landscape width',()=>{
  assert.deepEqual(scaledVideoDimensions(1920,1080),{width:720,height:405});
});
test('scaledVideoDimensions caps portrait height without changing orientation',()=>{
  assert.deepEqual(scaledVideoDimensions(1080,1920),{width:405,height:720});
});
test('scaledVideoDimensions never enlarges small video',()=>{
  assert.deepEqual(scaledVideoDimensions(640,360),{width:640,height:360});
});
test('scaledVideoDimensions rejects invalid dimensions',()=>{
  assert.deepEqual(scaledVideoDimensions(0,1080),{width:0,height:0});
});

test('calculateFrameMetrics returns measurable 2D body geometry without inventing missing joints',()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
  points[11]={x:.4,y:.3,visibility:1}; points[12]={x:.6,y:.3,visibility:1};
  points[23]={x:.43,y:.55,visibility:1}; points[24]={x:.57,y:.55,visibility:1};
  points[25]={x:.43,y:.72,visibility:1}; points[26]={x:.57,y:.72,visibility:1};
  points[27]={x:.4,y:.92,visibility:1}; points[28]={x:.6,y:.92,visibility:1};
  points[13]={x:.35,y:.4,visibility:1}; points[15]={x:.3,y:.5,visibility:1};
  points[14]={x:.65,y:.4,visibility:1}; points[16]={x:.7,y:.5,visibility:1};
  const metrics=calculateFrameMetrics(points);
  assert.equal(metrics.shoulder_tilt_deg,0);
  assert.equal(metrics.pelvis_tilt_deg,0);
  assert.equal(metrics.shoulder_pelvis_tilt_difference_deg,0);
  assert.ok(metrics.stance_width_to_body_height_ratio>0);
  assert.equal(metrics.left_elbow_height_relative_to_shoulder_ratio,-0.4);
  assert.equal(metrics.right_elbow_height_relative_to_shoulder_ratio,-0.4);
  assert.equal(metrics.camera_plane_note.includes('2D'),true);
});
test('calculateFrameMetrics refuses ratios when torso or body endpoints are not sufficiently visible',()=>{
  const points=Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
  points[11]={x:.4,y:.3,visibility:1};points[12]={x:.6,y:.3,visibility:1};
  points[23]={x:.43,y:.55,visibility:.2};points[24]={x:.57,y:.55,visibility:.2};
  points[27]={x:.4,y:.92,visibility:1};points[28]={x:.6,y:.92,visibility:1};
  points[13]={x:.35,y:.4,visibility:1};points[14]={x:.65,y:.4,visibility:1};
  const metrics=calculateFrameMetrics(points);
  assert.equal(metrics.left_elbow_height_relative_to_shoulder_ratio,null);
  assert.equal(metrics.right_elbow_height_relative_to_shoulder_ratio,null);
  points[23].visibility=1;points[24].visibility=1;
  points[11].visibility=.2;points[12].visibility=.2;
  const lowShoulderMetrics=calculateFrameMetrics(points);
  assert.equal(lowShoulderMetrics.stance_width_to_body_height_ratio,null);
});
test('summarizeFrameMetrics never bridges pelvis movement across an untracked source frame',()=>{
  const result=summarizeFrameMetrics([
    {tracking_status:'tracked',frame_metrics:{body_center_x:.1,body_center_y:.2}},
    {tracking_status:'identity_uncertain',frame_metrics:{body_center_x:.5,body_center_y:.5}},
    {tracking_status:'tracked',frame_metrics:{body_center_x:.9,body_center_y:.8}},
    {tracking_status:'tracked',frame_metrics:{body_center_x:.95,body_center_y:.8}},
  ]);
  assert.equal(result.body_center_path_image_ratio.valid_samples,2);
  assert.equal(result.body_center_path_image_ratio.observed_segments,1);
  assert.equal(result.body_center_path_image_ratio.total,.05);
});

test('summarizeFrameMetrics reports only metrics that have valid samples',()=>{
  const result=summarizeFrameMetrics([
    {tracking_status:'tracked',frame_metrics:{trunk_lean_from_vertical_deg:5,body_center_x:.4,body_center_y:.5}},
    {tracking_status:'tracked',frame_metrics:{trunk_lean_from_vertical_deg:9,body_center_x:.5,body_center_y:.5}},
    {tracking_status:'tracked',frame_metrics:{trunk_lean_from_vertical_deg:null,body_center_x:.6,body_center_y:.5}},
  ]);
  assert.equal(result.trunk_lean_from_vertical_deg.valid_samples,2);
  assert.equal(result.trunk_lean_from_vertical_deg.mean,7);
  assert.equal(result.body_center_path_image_ratio.valid_samples,3);
  assert.equal(result.left_knee_flexion_proxy_deg,undefined);
  const withUntracked = summarizeFrameMetrics([{tracking_status:'tracked',frame_metrics:{trunk_lean_from_vertical_deg:10,body_center_x:.2,body_center_y:.2}},{tracking_status:'identity_uncertain',frame_metrics:{trunk_lean_from_vertical_deg:179,body_center_x:.9,body_center_y:.9}}]);
  assert.equal(withUntracked.trunk_lean_from_vertical_deg.mean,10);
  assert.equal(withUntracked.body_center_path_image_ratio,undefined);
});

import { selectAnnotatedPoseKeyframes } from './video-pose.js';

test('keyframe gallery keeps only real annotated images and orders them by timestamp',()=>{
  const frames=[
    {timestamp:2,overlay_data_url:'data:image/jpeg;base64,bbb'},
    {timestamp:1,overlay_data_url:'data:image/jpeg;base64,aaa'},
    {timestamp:1.5,overlay_data_url:null},
    {timestamp:3,overlay_data_url:'https://example.test/frame.jpg'},
  ];
  assert.deepEqual(selectAnnotatedPoseKeyframes(frames).map(frame=>frame.timestamp),[1,2]);
});
test('keyframe gallery never exceeds eight images',()=>{
  const frames=Array.from({length:12},(_,index)=>({timestamp:index,overlay_data_url:'data:image/jpeg;base64,frame'}));
  assert.equal(selectAnnotatedPoseKeyframes(frames,20).length,8);
});

import { selectBestAnnotatedPoseFrame } from './video-pose.js';

test('best pose overlay is selected only from frames that actually contain an annotated image',()=>{
  const best={timestamp:2,visibility:.92,overlay_data_url:'data:image/jpeg;base64,best'};
  const frames=[
    {timestamp:1,visibility:.75,overlay_data_url:'data:image/jpeg;base64,available'},
    {timestamp:2,visibility:.99,overlay_data_url:null},
    best,
  ];
  assert.equal(selectBestAnnotatedPoseFrame(frames),best);
});
test('best pose overlay is null when no frame image was exported',()=>{
  assert.equal(selectBestAnnotatedPoseFrame([{visibility:.99,overlay_data_url:null}]),null);
});

import { calculatePoseSampleCount, summarizePoseTrackingCoverage, chooseAdaptivePoseSamplingRate, updateAdaptivePoseSamplingRate } from './video-pose.js';

test('pose sampling supports a 50 fps target and caps at 1000 observations',()=>{
  assert.equal(calculatePoseSampleCount(1),30);
  assert.equal(calculatePoseSampleCount(5.29),158);
  assert.equal(calculatePoseSampleCount(15),450);
  assert.equal(calculatePoseSampleCount(20),600);
  assert.equal(calculatePoseSampleCount(20,50),1000);
  assert.equal(calculatePoseSampleCount(30,50),1000);
});
test('pose sampling supports twenty, thirty and twenty-four fps fallback profiles',()=>{
  assert.equal(calculatePoseSampleCount(10,20),200);
  assert.equal(calculatePoseSampleCount(10,30),300);
  assert.equal(calculatePoseSampleCount(10,24),240);
  assert.equal(calculatePoseSampleCount(10,60),0);
});
test('adaptive sampling rechecks rolling inference windows and only steps down during a run',()=>{
  assert.equal(updateAdaptivePoseSamplingRate(50,50,Array(8).fill(18)),50);
  assert.equal(updateAdaptivePoseSamplingRate(50,50,Array(8).fill(38)),30);
  assert.equal(updateAdaptivePoseSamplingRate(30,50,Array(8).fill(60)),20);
  assert.equal(updateAdaptivePoseSamplingRate(20,50,Array(8).fill(10)),20);
  assert.equal(updateAdaptivePoseSamplingRate(30,50,Array(8).fill(18)),30);
  assert.equal(updateAdaptivePoseSamplingRate(50,50,Array(7).fill(60)),50);
});

test('adaptive sampling keeps 50 fps on fast devices and falls back when inference is slow',()=>{
  assert.equal(chooseAdaptivePoseSamplingRate(50,Array(8).fill(18)),50);
  assert.equal(chooseAdaptivePoseSamplingRate(50,Array(8).fill(38)),30);
  assert.equal(chooseAdaptivePoseSamplingRate(50,Array(8).fill(60)),20);
  assert.equal(chooseAdaptivePoseSamplingRate(30,Array(8).fill(50)),20);
  assert.equal(chooseAdaptivePoseSamplingRate(20,Array(8).fill(10)),20);
  assert.equal(chooseAdaptivePoseSamplingRate(50,Array(7).fill(60)),50);
});
test('pose sampling rejects windows shorter than one second and invalid durations',()=>{
  assert.equal(calculatePoseSampleCount(.99),0);
  assert.equal(calculatePoseSampleCount(Number.NaN),0);
});

import { selectTargetedPoseKeyframes } from './video-pose.js';

test('targeted keyframes prioritize measured extremes for the requested criterion', () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    timestamp: index * 0.5,
    tracking_status: 'tracked',
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    frame_metrics: { left_knee_flexion_proxy_deg: index === 5 ? 62 : 20 + index },
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['flexion des jambes'], 3);
  assert.equal(selected.length, 3);
  assert.ok(selected.some(frame => frame.timestamp === 2.5));
  assert.deepEqual(selected.map(frame => frame.timestamp), [...selected.map(frame => frame.timestamp)].sort((a,b) => a-b));
});

test('elbow-height keyframes are ranked by relative elbow height, not elbow angle', () => {
  const heights = [0.1, 0.2, 0.9, 0.3, 0.4, 0.5, 0.6, 0.7];
  const frames = heights.map((height, index) => ({
    timestamp: index * 0.5,
    tracking_status: 'tracked',
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    frame_metrics: {
      right_elbow_height_relative_to_shoulder_ratio: height,
      right_elbow_interior_angle_deg: index === 0 ? 179 : 80 + index,
    },
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['Hauteur du coude'], 3);
  assert.ok(selected.some(frame => frame.timestamp === 1));
  assert.ok(!selected.some(frame => frame.timestamp === 0));
});

test('arm-trunk keyframes are ranked using arm-trunk deviation, not an unrelated elbow angle', () => {
  const values = [90, 91, 89, 90];
  const frames = values.map((value, index) => ({
    timestamp: index * 0.5,
    tracking_status: 'tracked',
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    joint_angles: { right_arm_torso: value, right_elbow: index === 0 ? 179 : 80 },
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['Angle bras-tronc'], 2);
  assert.deepEqual(selected.map(frame => frame.timestamp), [0.5, 1]);
});

test('targeted keyframes do not invent images or exceed the requested cap', () => {
  const frames = Array.from({ length: 12 }, (_, index) => ({
    timestamp: index,
    tracking_status: 'tracked',
    overlay_data_url: index % 2 ? null : 'data:image/jpeg;base64,frame',
    frame_metrics: { trunk_lean_from_vertical_deg: index },
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['inclinaison du tronc'], 4);
  assert.equal(selected.length, 4);
  assert.ok(selected.every(frame => typeof frame.overlay_data_url === 'string'));
});

test('targeted keyframes do not rank axial shoulder rotation from a 2D shoulder-line tilt', () => {
  const frames = Array.from({ length: 8 }, (_, index) => ({
    timestamp: index,
    tracking_status: 'tracked',
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    frame_metrics: { shoulder_pelvis_tilt_difference_deg: index * 3 },
  }));
  assert.deepEqual(selectTargetedPoseKeyframes(frames, ['Rotation des épaules'], 3), []);
});

test('segmentTargetedKeyframesByTime maps selected frames into temporal thirds without claiming biomechanical phases',()=>{
  const frames=[{timestamp: 1, tracking_status: 'tracked'},
    {timestamp: 4, tracking_status: 'tracked'},
    {timestamp: 8, tracking_status: 'tracked'}];
  const result=segmentTargetedKeyframesByTime(frames,0,9);
  assert.equal(result.available,true);
  assert.equal(result.method,'equal_temporal_thirds');
  assert.deepEqual(result.phases.map(phase=>phase.keyframe_timestamps),[[1],[4],[8]]);
  assert.equal(result.impact_detection,'not_detected');
  assert.equal(result.coach_validation_required,true);
  assert.match(result.note,/contact balle-raquette ne sont pas détectés/);
});
test('segmentTargetedKeyframesByTime rejects invalid time windows',()=>{
  assert.equal(segmentTargetedKeyframesByTime([{timestamp: 1, tracking_status: 'tracked'}],0,0).available,false);
  assert.deepEqual(segmentTargetedKeyframesByTime(null,0,2).phases,[]);
});


test('kinematic phase segmentation detects a wrist-motion peak without claiming racket contact',()=>{
  const frames=Array.from({length:11},(_,i)=>{
    const x=[.1,.12,.15,.22,.35,.55,.72,.82,.87,.89,.9][i];
    const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
    landmarks[16]={x,y:.2,visibility:1};landmarks[14]={x:x-.04,y:.25,visibility:1};landmarks[12]={x:.5,y:.3,visibility:1};
    return {timestamp: i*.1,
    tracking_status: 'tracked',visibility:.95,landmarks,frame_metrics:{left_knee_flexion_proxy_deg:20+i,right_knee_flexion_proxy_deg:22+i}};
  });
  const result=segmentTargetedKeyframesByKinematics(frames);
  assert.equal(result.available,true);
  assert.equal(result.method,'landmark_kinematics_peak_velocity');
  assert.equal(result.phases.length,3);
  assert.equal(result.impact_detection,'not_detected');
  assert.equal(result.coach_validation_required,true);
  assert.equal(result.evidence_status,'kinematic_candidate_only');
  assert.ok(result.peak_wrist_motion_seconds>0);
});
test('kinematic phase segmentation refuses insufficient or poorly visible wrist data',()=>{
  assert.equal(segmentTargetedKeyframesByKinematics([]).available,false);
  const frames=Array.from({length:10},(_,i)=>({timestamp: i*.1,
    tracking_status: 'tracked',landmarks:[]}));
  assert.equal(segmentTargetedKeyframesByKinematics(frames).available,false);
});

test('kinematic phase segmentation excludes frames without reliable target tracking',()=>{
  const frames=Array.from({length:12},(_,i)=>{
    const landmarks=Array.from({length:33},()=>({x:.5,y:.5,visibility:.9}));
    landmarks[16]={x:.3+(i%4)*.08,y:.4,visibility:.95};
    return {timestamp:i*.1,tracking_status:i%2===0?'identity_uncertain':'tracked',visibility:.9,landmarks,
      frame_metrics:{left_knee_flexion_proxy_deg:20,right_knee_flexion_proxy_deg:22}};
  });
  const result=segmentTargetedKeyframesByKinematics(frames);
  assert.equal(result.available,false);
  assert.match(result.note,/huit images consécutives avec une identité et une pose suivies/);
});


test('three targeted keyframes cover the beginning, middle and end of the clip when evidence exists', () => {
  const frames = Array.from({ length:  12 }, (_, index) => ({
    timestamp: index,
    tracking_status: 'tracked',
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    frame_metrics: { right_elbow_height_relative_to_shoulder_ratio: index / 10 }
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['Hauteur du coude'], 3);
  assert.equal(selected.length, 3);
  assert.ok(selected[0].timestamp <= 3);
  assert.ok(selected[1].timestamp >= 4 && selected[1].timestamp <= 7);
  assert.ok(selected[2].timestamp >= 8);
});


test('visually observable but non-measurable criteria still receive three manual-review keyframes', () => {
  const frames = Array.from({ length: 9 }, (_, index) => ({
    timestamp: index,
    tracking_status: 'tracked',
    visibility: 0.9,
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    landmarks: Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }))
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['Position du coude'], 3, 'right');
  assert.equal(selected.length, 3);
  assert.deepEqual(selected.map(frame => frame.timestamp), [0, 3, 6]);
  assert.ok(selected.every(frame => !frame.frame_metrics));
});


test('targeted keyframes never fill the three slots with near-duplicate moments', () => {
  const frames = Array.from({ length: 3 }, (_, index) => ({
    timestamp: index * 0.1,
    tracking_status: 'tracked',
    overlay_data_url: 'data:image/jpeg;base64,frame' + index,
    frame_metrics: { right_elbow_height_relative_to_shoulder_ratio: index / 10 }
  }));
  const selected = selectTargetedPoseKeyframes(frames, ['Hauteur du coude'], 3);
  assert.equal(selected.length, 1);
  assert.deepEqual(selected.map(frame => frame.timestamp), [0]);
});

test('targeted keyframes exclude every frame whose player identity or pose tracking is not reliable', () => {
  const invalidStatuses = ['lost', 'identity_uncertain', 'occluded', 'identity_lost', 'low_visibility', 'selection_required'];
  const frames = [
    { timestamp: 0, tracking_status: 'tracked', overlay_data_url: 'data:image/jpeg;base64,valid', frame_metrics: { right_elbow_height_relative_to_shoulder_ratio: 0.5 } },
    ...invalidStatuses.map((status, index) => ({
      timestamp: index + 1,
      tracking_status: status,
      overlay_data_url: 'data:image/jpeg;base64,invalid',
      frame_metrics: { right_elbow_height_relative_to_shoulder_ratio: 100 + index },
    })),
  ];
  const selected = selectTargetedPoseKeyframes(frames, ['Hauteur du coude'], 8);
  assert.deepEqual(selected.map(frame => frame.timestamp), [0]);
});

test('targeted keyframes return no image when all annotated frames are untracked', () => {
  const frames = ['lost', 'identity_uncertain', 'occluded'].map((status, index) => ({
    timestamp: index,
    tracking_status: status,
    overlay_data_url: 'data:image/jpeg;base64,unreliable',
    frame_metrics: { trunk_lean_from_vertical_deg: 90 },
  }));
  assert.deepEqual(selectTargetedPoseKeyframes(frames, ['Inclinaison du tronc'], 3), []);
});

test('pose tracking coverage counts explicit lost frames and measures the longest unsupported interval',()=>{
  const tracked=Array.from({length:5},(_,i)=>({timestamp:i*.1,tracking_status:'tracked',visibility:.9,landmarks:Array.from({length:33},()=>({visibility:.9}))}));
  const frames=[tracked[0],tracked[1],{timestamp:.2,visibility:0,landmarks:[],tracking_status:'lost'},tracked[3],tracked[4]];
  const coverage=summarizePoseTrackingCoverage(frames,.4);
  assert.equal(coverage.sample_count,5);
  assert.equal(coverage.detected_samples,4);
  assert.equal(coverage.coverage_ratio,.8);
  assert.equal(coverage.longest_gap_seconds,.2);
});
test('pose tracking coverage reports no evidence instead of fabricating a full-body track',()=>{
  const coverage=summarizePoseTrackingCoverage([{timestamp:.05,visibility:0,landmarks:[],tracking_status:'lost'}],1);
  assert.equal(coverage.detected_samples,0);
  assert.equal(coverage.coverage_ratio,0);
  assert.equal(coverage.longest_gap_seconds,1);
});

test('per-joint tracking distinguishes tracked, low-confidence and lost landmarks without interpolation',()=>{
  const landmarks=Array.from({length:33},()=>({x:0.5,y:0.5,visibility:0.9}));
  landmarks[3].visibility=0.5;
  landmarks[4].visibility=0.2;
  const states=classifyPoseJointTracking(landmarks);
  assert.equal(states[0].status,'tracked');
  assert.equal(states[3].status,'low_confidence');
  assert.equal(states[4].status,'lost');
  assert.equal(states.length,33);
  assert.deepEqual(classifyPoseJointTracking([]),[]);
});

test('summarizePoseTrackingCoverage uses the absolute analysis window and counts only fully tracked poses',()=>{
  const pose=(timestamp,visibility=0.9)=>({timestamp,visibility,tracking_status:visibility>=.65?'tracked':'low_visibility',landmarks:Array.from({length:33},()=>({visibility}))});
  const result=summarizePoseTrackingCoverage([pose(10.1),pose(10.5,0.5),pose(10.9)],1,10);
  assert.equal(result.sample_count,3);
  assert.equal(result.detected_samples,2);
  assert.equal(result.coverage_ratio,0.667);
  assert.equal(result.longest_gap_seconds,0.8);
  assert.equal(result.window_start_seconds,10);
  assert.equal(result.window_end_seconds,11);
});
test('summarizePoseTrackingCoverage reports the full window as a gap when no pose is tracked',()=>{
  const frames=[{timestamp:4.2,visibility:0.5,landmarks:Array.from({length:33},()=>({visibility:0.5}))}];
  const result=summarizePoseTrackingCoverage(frames,2,4);
  assert.equal(result.detected_samples,0);
  assert.equal(result.coverage_ratio,0);
  assert.equal(result.longest_gap_seconds,2);
});


test('conserve des statuts distincts pour occultation, identité incertaine et perte du joueur',()=>{
  assert.equal(classifyPoseIdentityTrackingStatus('occluded'),'occluded');
  assert.equal(classifyPoseIdentityTrackingStatus('identity_uncertain'),'identity_uncertain');
  assert.equal(classifyPoseIdentityTrackingStatus('identity_lost'),'identity_lost');
  assert.equal(classifyPoseIdentityTrackingStatus('selection_required'),'selection_required');
  assert.equal(classifyPoseIdentityTrackingStatus('not_selected'),'not_selected');
  assert.equal(classifyPoseIdentityTrackingStatus('locked'),null);
  assert.equal(classifyPoseIdentityTrackingStatus(null),null);
});


test('la lecture masque le squelette si l’image analysée la plus proche est perdue', () => {
  const valid = { timestamp: 1.02, tracking_status: 'tracked', landmarks: Array.from({length:33}, () => ({x:0.5,y:0.5})), joint_angles: {right_elbow: 140} };
  const lost = { timestamp: 1.01, tracking_status: 'lost', landmarks: Array.from({length:33}, () => ({x:0.1,y:0.1})) };
  const far = { timestamp: 1.2, tracking_status: 'tracked', landmarks: valid.landmarks };
  assert.equal(selectObservedPoseFrameForPlayback([lost, far, valid], 1.0, 0.05), null);
  assert.equal(selectObservedPoseFrameForPlayback([valid, lost], 1.02, 0.05), valid);
  assert.equal(selectObservedPoseFrameForPlayback([lost, far], 1.0, 0.05), null);
  assert.equal(selectObservedPoseFrameForPlayback([valid], Number.NaN), null);
});

test('la lecture refuse une pose suivie sans 33 repères', () => {
  assert.equal(selectObservedPoseFrameForPlayback([{timestamp:1,tracking_status:'tracked',landmarks:Array(10).fill({})}],1), null);
});


test('les angles affichés en lecture restent limités aux critères réellement enregistrés sur l’image', () => {
  const angles = { left_elbow: 132, right_elbow: 145, left_knee: 118, right_knee: 121 };
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Angle du coude droit']), [
    { key: 'right_elbow', label: 'Coude D', value: 145 }
  ]);
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Angle du coude gauche']), [
    { key: 'left_elbow', label: 'Coude G', value: 132 }
  ]);
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Flexion du genou']), [
    { key: 'left_knee', label: 'Genou G', value: 118 },
    { key: 'right_knee', label: 'Genou D', value: 121 }
  ]);
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Déplacement du bassin']), []);
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Rotation des épaules']), []);
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Rotation du bassin']), []);
  assert.deepEqual(filterPlaybackJointAngles(angles, ['Placement des appuis']), []);
  assert.deepEqual(filterPlaybackJointAngles(angles, []), []);
});

test('les angles de lecture restent strictement liés au critère observé et au côté demandé',()=>{
  const angles={left_elbow:112,right_elbow:138,left_knee:96,right_knee:121};
  assert.deepEqual(filterPlaybackJointAngles(angles,['Coude droit']),[
    {key:'right_elbow',label:'Coude D',value:138}
  ]);
  assert.deepEqual(filterPlaybackJointAngles(angles,['Genou gauche']),[
    {key:'left_knee',label:'Genou G',value:96}
  ]);
  assert.deepEqual(filterPlaybackJointAngles(angles,['Épaule']),[]);
  assert.deepEqual(filterPlaybackJointAngles(angles,['Rotation du bassin']),[]);
});

test('aucun angle de lecture ne peut être repris sans image suivie valide',()=>{
  const lost={timestamp:2,tracking_status:'lost',landmarks:[],joint_angles:{right_elbow:138}};
  const uncertain={timestamp:2.1,tracking_status:'identity_uncertain',landmarks:[],joint_angles:{right_elbow:138}};
  assert.equal(selectObservedPoseFrameForPlayback([lost],2),null);
  assert.equal(selectObservedPoseFrameForPlayback([uncertain],2.1),null);
});
