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

test('demande au coach de choisir lorsque plusieurs joueurs sont visibles au départ',()=>{
  const result=selectLockedPoseCandidate([pose(0.3),pose(0.8,1.2)],null,1000);
  assert.equal(result.status,'selection_required');
  assert.equal(result.landmarks,null);
  assert.equal(result.state,null);
  assert.equal(result.diagnostics.candidate_count,2);
  assert.equal(result.diagnostics.reason,'multiple_people_detected_choose_target');
});

test('verrouille exactement le candidat explicitement choisi par le coach',()=>{
  const target=pose(0.8,1.2);
  const result=selectLockedPoseCandidate([pose(0.3),target],null,1000,1);
  assert.equal(result.status,'selected');
  assert.equal(result.diagnostics.selected_index,1);
  assert.equal(result.diagnostics.selection_source,'explicit');
  assert.equal(result.landmarks[11].x,target[11].x);
});

test('refuse un index de sélection qui ne correspond à aucun candidat valide',()=>{
  const result=selectLockedPoseCandidate([pose(0.3),pose(0.8)],null,1000,7);
  assert.equal(result.status,'selection_required');
  assert.equal(result.landmarks,null);
});

test('masque le squelette lorsque deux joueurs deviennent indiscernables au croisement',()=>{
  const first=selectLockedPoseCandidate([pose(0.35)],null,1000);
  // Deux candidats très proches : l'association ne doit pas choisir arbitrairement.
  const crossing=selectLockedPoseCandidate([pose(0.48),pose(0.50)],first.state,1133);
  assert.equal(crossing.status,'identity_uncertain');
  assert.equal(crossing.landmarks,null);
  assert.equal(crossing.state.locked,true);
});

test('réacquiert la cible après une ambiguïté lorsque sa trajectoire redevient identifiable',()=>{
  const first=selectLockedPoseCandidate([pose(0.35)],null,1000);
  const crossing=selectLockedPoseCandidate([pose(0.48),pose(0.50)],first.state,1133);
  assert.equal(crossing.status,'identity_uncertain');
  const reacquiredPose=pose(0.43);
  const reacquired=selectLockedPoseCandidate([reacquiredPose],crossing.state,1166);
  assert.equal(reacquired.status,'locked');
  assert.equal(reacquired.landmarks,reacquiredPose);
});

test('ne verrouille pas un candidat invalide pendant une occultation partielle',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const partial=pose(0.31);
  partial[11]={x:0.31,y:0.25,visibility:0.1};
  partial[12]={x:0.31,y:0.25,visibility:0.1};
  partial[23]={x:0.31,y:0.55,visibility:0.1};
  partial[24]={x:0.31,y:0.55,visibility:0.1};
  const result=selectLockedPoseCandidate([partial],first.state,1033);
  assert.equal(result.status,'occluded');
  assert.equal(result.landmarks,null);
});


test('ignore une image horodatée à l’identique sans corrompre la vitesse du suivi',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const duplicate=selectLockedPoseCandidate([pose(0.8)],first.state,1000);
  assert.equal(duplicate.status,'identity_uncertain');
  assert.equal(duplicate.landmarks,null);
  assert.equal(duplicate.diagnostics.reason,'non_increasing_timestamp');
  assert.equal(duplicate.state,first.state);
  const nextPose=pose(0.32);
  const next=selectLockedPoseCandidate([nextPose],duplicate.state,1033);
  assert.equal(next.status,'locked');
  assert.equal(next.landmarks,nextPose);
  assert.ok(Math.abs(next.state.velocity.x)<2);
});

test('refuse une image arrivée dans le désordre sans modifier le dernier verrouillage',()=>{
  const first=selectLockedPoseCandidate([pose(0.3)],null,1000);
  const second=selectLockedPoseCandidate([pose(0.32)],first.state,1033);
  const outOfOrder=selectLockedPoseCandidate([pose(0.1)],second.state,1016);
  assert.equal(outOfOrder.status,'identity_uncertain');
  assert.equal(outOfOrder.landmarks,null);
  assert.equal(outOfOrder.state,second.state);
});


test('refuse une association ambiguë lors d’un changement de direction rapide plutôt que suivre un autre joueur',()=>{
  const first=selectLockedPoseCandidate([pose(0.35)],null,1000);
  const moving=selectLockedPoseCandidate([pose(0.42)],first.state,1033);
  assert.equal(moving.status,'locked');
  // La cible repart brusquement vers la gauche tandis qu’un autre joueur occupe
  // la zone prédite par l’ancienne vitesse : l’identité ne doit pas basculer.
  const reversal=pose(0.39);
  const other=pose(0.56,1.02);
  const result=selectLockedPoseCandidate([other,reversal],moving.state,1066);
  assert.notEqual(result.landmarks,other);
});

test('conserve la bonne identité lors d’un changement de direction rapide malgré un autre candidat sur l’ancienne trajectoire',()=>{
  const first=selectLockedPoseCandidate([pose(0.30)],null,1000);
  const moving=selectLockedPoseCandidate([pose(0.40)],first.state,1100);
  assert.equal(moving.status,'locked');
  const reversedTarget=pose(0.38);
  const distractorOnOldTrajectory=pose(0.50);
  const reversed=selectLockedPoseCandidate([distractorOnOldTrajectory,reversedTarget],moving.state,1200);
  assert.equal(reversed.status,'locked');
  assert.equal(reversed.diagnostics.selected_index,1);
  assert.equal(reversed.landmarks[11].x,reversedTarget[11].x);
});

test('réacquiert la même cible après une occultation brève lorsque sa position et sa morphologie restent cohérentes',()=>{
  const first=selectLockedPoseCandidate([pose(0.30)],null,1000);
  const hidden=selectLockedPoseCandidate([],first.state,1066);
  assert.equal(hidden.status,'occluded');
  const target=pose(0.32);
  const reacquired=selectLockedPoseCandidate([target],hidden.state,1099);
  assert.equal(reacquired.status,'locked');
  assert.equal(reacquired.landmarks,target);
  assert.equal(reacquired.diagnostics.selected_index,0);
});

test('refuse toute réacquisition automatique après occultation longue même si un candidat revient à la position initiale',()=>{
  const first=selectLockedPoseCandidate([pose(0.30)],null,1000);
  const hidden=selectLockedPoseCandidate([],first.state,2001);
  assert.equal(hidden.status,'identity_lost');
  const apparentSamePlayer=pose(0.30);
  const returned=selectLockedPoseCandidate([apparentSamePlayer],hidden.state,2034);
  assert.equal(returned.status,'identity_lost');
  assert.equal(returned.landmarks,null);
  assert.equal(returned.diagnostics.reason,'manual_reselection_required');
});

test('masque la cible lorsque deux candidats restent trop proches au moment de la réacquisition',()=>{
  const first=selectLockedPoseCandidate([pose(0.30)],null,1000);
  const hidden=selectLockedPoseCandidate([],first.state,1100);
  const a=pose(0.38);
  const b=pose(0.385);
  const result=selectLockedPoseCandidate([a,b],hidden.state,1133);
  assert.equal(result.status,'identity_uncertain');
  assert.equal(result.landmarks,null);
});
