import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPoseBodyReference, updatePoseContinuity } from './video-pose-continuity.js';

function fullPose(xOffset = 0) {
  return Array.from({ length: 33 }, (_, index) => ({
    x: 0.1 + (index % 5) * 0.08 + xOffset,
    y: 0.12 + Math.floor(index / 5) * 0.09,
    visibility: 1
  }));
}

test('reacquiert le joueur après deux observations valides sans raccorder une ancienne trajectoire', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  assert.equal(first.status, 'uncertain');
  const second = updatePoseContinuity(fullPose(0.01), first.state, 1033);
  assert.equal(second.status, 'tracked');
  assert.equal(second.diagnostics.visible_landmarks, 33);
});

test('réinitialise le suivi après une image sans pose et ne conserve aucun squelette fantôme', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  const second = updatePoseContinuity(fullPose(), first.state, 1033);
  assert.equal(second.status, 'tracked');
  const lost = updatePoseContinuity([], second.state, 1066);
  assert.equal(lost.status, 'lost');
  assert.equal(lost.landmarks.length, 0);
  assert.equal(lost.state.smoothed_landmarks, null);
  const reacquired = updatePoseContinuity(fullPose(0.3), lost.state, 1099);
  assert.equal(reacquired.status, 'uncertain');
});

test('ne lisse jamais une articulation non observée en recopiant son ancienne position', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  const second = updatePoseContinuity(fullPose(), first.state, 1033);
  const raw = fullPose(0.02);
  raw[15] = { ...raw[15], visibility: 0 };
  const third = updatePoseContinuity(raw, second.state, 1066);
  assert.equal(third.status, 'tracked');
  assert.equal(third.landmarks[15].visibility, 0);
  assert.equal(third.landmarks[15].x, raw[15].x);
});

test('calcule les repères corporels uniquement à partir de points réellement visibles', () => {
  const pose = fullPose();
  const reference = buildPoseBodyReference(pose);
  assert.ok(reference.shoulder_center);
  assert.ok(reference.pelvis_center);
  assert.ok(reference.shoulder_width > 0);
  pose[11] = { ...pose[11], visibility: 0 };
  const partial = buildPoseBodyReference(pose);
  assert.equal(partial.shoulder_center, null);
  assert.equal(partial.shoulder_width, null);
});

test('ne considère pas les articulations hors image comme des observations visibles', () => {
  const pose = fullPose();
  pose.forEach(point => { point.x = 1.2; });
  const result = updatePoseContinuity(pose, null, 1000);
  assert.equal(result.status, 'lost');
  assert.equal(result.diagnostics.visible_landmarks, 0);
});

test('interrompt la continuité sur un saut spatial brutal et exige une réacquisition stable', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  const second = updatePoseContinuity(fullPose(0.01), first.state, 1033);
  assert.equal(second.status, 'tracked');
  const jump = updatePoseContinuity(fullPose(0.55), second.state, 1066);
  assert.equal(jump.status, 'uncertain');
  assert.equal(jump.diagnostics.continuity_break, true);
  const stable = updatePoseContinuity(fullPose(0.55), jump.state, 1099);
  assert.equal(stable.status, 'tracked');
});

test('réinitialise la réacquisition après un intervalle temporel trop long', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  const second = updatePoseContinuity(fullPose(), first.state, 1033);
  assert.equal(second.status, 'tracked');
  const gap = updatePoseContinuity(fullPose(), second.state, 1300);
  assert.equal(gap.status, 'uncertain');
});

test('suit un changement de direction rapide sans retard de lissage', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  const second = updatePoseContinuity(fullPose(0.01), first.state, 1033);
  assert.equal(second.status, 'tracked');
  const movingRight = updatePoseContinuity(fullPose(0.09), second.state, 1066);
  assert.equal(movingRight.status, 'tracked');
  const reversalRaw = fullPose(-0.07);
  const reversal = updatePoseContinuity(reversalRaw, movingRight.state, 1099);
  assert.equal(reversal.status, 'tracked');
  // Une inversion rapide doit suivre la détection réelle, sans moyenne qui reste derrière.
  assert.ok(Math.abs(reversal.landmarks[11].x - reversalRaw[11].x) < 0.00001);
  assert.ok(Math.abs(reversal.landmarks[12].x - reversalRaw[12].x) < 0.00001);
});

test('lisse légèrement les petites variations lorsque le joueur est presque immobile', () => {
  const first = updatePoseContinuity(fullPose(), null, 1000);
  const second = updatePoseContinuity(fullPose(0.01), first.state, 1033);
  const raw = fullPose(0.011);
  const result = updatePoseContinuity(raw, second.state, 1066);
  assert.equal(result.status, 'tracked');
  assert.ok(result.landmarks[11].x > second.landmarks[11].x);
  assert.ok(result.landmarks[11].x < raw[11].x);
});
