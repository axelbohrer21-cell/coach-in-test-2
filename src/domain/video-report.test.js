import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalReport } from './video-report.js';

function poseFixture({frames=12,visibility=.9,samples=20}={}) {
  const values=Array.from({length:frames},(_,i)=>({
    timestamp:Number((i*.1).toFixed(2)),
    visibility,
    joint_angles:{
      left_knee:120+i,right_knee:118+i,left_elbow:90+i,right_elbow:92+i,
      left_arm_torso:70,right_arm_torso:72,leg_spread:110
    }
  }));
  return {
    available:true,
    frames:values,
    summary:{
      frames_detected:frames,samples_requested:samples,mean_visibility:visibility,
      metrics:{
        trunk_lean_from_vertical_deg:{mean:12,min:8,max:16,valid_samples:frames},
        stance_width_to_body_height_ratio:{mean:.3,min:.25,max:.35,valid_samples:frames}
      }
    }
  };
}

test('builds a report with the established top-level contract',()=>{
  const report=buildLocalReport(poseFixture(), 'Coup droit', 'Geste observé : Régularité coup droit', {
    stroke_type:'forehand',handedness:'right',camera_view:'side',
    criterion_id:'criterion-1',criterion_label:'Régularité coup droit',subtheme:'Coup droit'
  });
  for(const key of ['summary','next_session_focus','phases','technical_readout','coach_checklist','strengths','corrections','confidence_scope','drills','limitations','confidence','pose_analysis','local_analysis']) {
    assert.ok(Object.hasOwn(report,key), 'missing '+key);
  }
  assert.equal(report.confidence,'élevée');
  assert.equal(report.phases.length,3);
  assert.equal(report.technical_readout.length,2);
  assert.equal(report.local_analysis.camera_view,'side');
  assert.equal(report.local_analysis.criterion_id,'criterion-1');
});

test('keeps low pose visibility separate from technical quality and recommends capture retake',()=>{
  const report=buildLocalReport(poseFixture({frames:5,visibility:.3,samples:30}),'Service','Service', {stroke_type:'serve'});
  assert.equal(report.confidence,'faible');
  assert.equal(report.corrections.some(item=>item.priority==='Priorité 1 · Qualité de la prise de vue'),true);
  assert.match(report.confidence_scope,/pas la justesse d’un diagnostic technique/);
});

test('uses the existing criterion-specific drill catalog and requires coach confirmation',()=>{
  const report=buildLocalReport(poseFixture(),'Service','Lancer latéral prononcé', {
    stroke_type:'serve',criterion_label:'Lancer latéral prononcé'
  });
  assert.equal(report.drills[0].name,'Service à blanc en trois temps');
  assert.equal(report.corrections[0].coach_confirmation_required,true);
});

test('does not propose a correction when capture evidence is insufficient',()=>{
  const report=buildLocalReport(poseFixture({frames:4,visibility:.5,samples:20}),'Tactique','Observation', {stroke_type:'general'});
  assert.equal(report.corrections.some(item=>item.coach_confirmation_required===true),false);
});

test('sanitizes and bounds coach-selected context in report metadata',()=>{
  const report=buildLocalReport(poseFixture(),' <b>Coup droit</b> ','objectif'.repeat(60), {
    stroke_type:'forehand',criterion_id:'id'.repeat(80),criterion_label:'Critère',subtheme:'Sous-thème'
  });
  assert.equal(report.local_analysis.theme,'<b>Coup droit</b>');
  assert.equal(report.local_analysis.criterion_id.length,100);
  assert.equal(report.local_analysis.objective.length,300);
});
