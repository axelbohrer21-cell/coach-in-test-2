import test from 'node:test';
import assert from 'node:assert/strict';
import { selectLockedPoseCandidate } from './video-pose-identity.js';

function pose(x=0.3,scale=1) {
  const p=Array.from({length:33},(_,i)=>({x:0.2+(i%5)*0.07,y:0.12+Math.floor(i/5)*0.08,visibility:1}));
  p[11]={x:x-0.04*scale,y:0.25,visibility:1};p[12]={x:x+0.04*scale,y:0.25,visibility:1};
  p[23]={x:x-0.03*scale,y:0.55,visibility:1};p[24]={x:x+0.03*scale,y:0.55,visibility:1};
  return p;
}

test('sélectionne une cible puis la conserve face à un autre joueur plus visible',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const targetPose=pose(0.32);
  const next=selectLockedPoseCandidate([pose(0.8,1.3),targetPose],first.state,1033);
  assert.equal(next.status,'locked');
  assert.equal(next.diagnostics.selected_index,1);
  assert.equal(next.landmarks[11].x,targetPose[11].x);
  assert.equal(next.landmarks[23].x,targetPose[23].x);
});

test('ne remplace pas le joueur ciblé pendant une occultation brève',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const hidden=selectLockedPoseCandidate([],first.state,1200);
  assert.equal(hidden.status,'occluded');
  assert.equal(hidden.landmarks,null);
  assert.equal(hidden.state.locked,true);
});

test('ne bascule pas sur un autre joueur lorsque la cible est occultée puis réapparaît',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const hidden=selectLockedPoseCandidate([],first.state,1100);
  const other=selectLockedPoseCandidate([pose(0.82,1.4)],hidden.state,1133);
  assert.equal(other.status,'identity_uncertain');
  assert.equal(other.landmarks,null);
});

test('perd explicitement le verrouillage après une occultation trop longue',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const hidden=selectLockedPoseCandidate([],first.state,2100);
  assert.equal(hidden.status,'identity_lost');
  assert.equal(hidden.state.locked,true);
  assert.equal(hidden.state.expired,true);
  assert.equal(selectLockedPoseCandidate([pose(0.3)],hidden.state,2133).status,'identity_lost');
});
