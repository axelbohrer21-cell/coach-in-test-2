import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFocusedTechnicalAnalysis, resolveVideoTechniqueFocus } from './video-technique-focus.js';

const frames=Array.from({length:6},(_,index)=>({
 timestamp:index*.1,
 frame_metrics:{
  shoulder_tilt_deg:10+index,
  trunk_lean_from_vertical_deg:4+index,
  left_elbow_interior_angle_deg:80+index,
  right_elbow_interior_angle_deg:92+index,
  left_knee_flexion_proxy_deg:25+index,
  right_knee_flexion_proxy_deg:28+index,
  stance_width_to_body_height_ratio:.3+index*.01,
  body_center_path_image_ratio:null
 }
}));

test('prioritizes the selected tennis gesture and limits the metrics to its technical focus',()=>{
 const result=buildFocusedTechnicalAnalysis(frames,{strokeType:'serve',criterionLabel:'Coude haut'});
 assert.equal(result.gesture_label,'Service');
 assert.deepEqual(result.metric_keys,['shoulder_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg']);
 assert.equal(result.status,'measured');
 assert.equal(result.coach_validation_required,true);
});

test('criterion overrides the generic gesture profile when the coach selects a precise technical point',()=>{
 const result=resolveVideoTechniqueFocus({strokeType:'forehand',criterionLabel:'Flexion des jambes'});
 assert.deepEqual(result.metric_keys,['left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','stance_width_to_body_height_ratio','trunk_lean_from_vertical_deg']);
 assert.ok(result.highlighted_landmarks.includes(25));
});

test('does not invent technical conclusions when too few valid frames exist',()=>{
 const result=buildFocusedTechnicalAnalysis(frames.slice(0,2),{strokeType:'backhand',criterionLabel:'Rotation des épaules'});
 assert.equal(result.status,'insufficient_evidence');
 assert.ok(result.observations.every(item=>item.status==='not_observable'));
 assert.match(result.summary,/pas suffisamment visible/);
});

test('keeps descriptive measurements and reports camera-plane limitations',()=>{
 const result=buildFocusedTechnicalAnalysis(frames,{strokeType:'volley',criterionLabel:'Prise de balle'});
 assert.ok(result.observations.some(item=>item.status==='measured'&&item.unit==='°'));
 assert.match(result.limitations.join(' '),/2D/);
});
