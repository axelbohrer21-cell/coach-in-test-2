import test from 'node:test';
import assert from 'node:assert/strict';
import { getTargetedOverlaySpec, selectTargetedPoseKeyframes } from './video-pose.js';

const image = 'data:image/jpeg;base64,AA==';
const frame = (timestamp, joint_angles = {}, frame_metrics = {}) => ({
  timestamp, tracking_status: 'tracked', visibility: 0.9, overlay_data_url: image, joint_angles, frame_metrics
});

test('coude: sélectionne les images selon les angles du coude uniquement', () => {
  const frames = [
    frame(0.1, { left_elbow: 95, right_elbow: 100, left_knee: 175 }),
    frame(0.5, { left_elbow: 145, right_elbow: 150, left_knee: 80 }),
    frame(0.9, { left_elbow: 110, right_elbow: 115, left_knee: 20 })
  ];
  const selected = selectTargetedPoseKeyframes(frames, ['Angle du coude'], 2);
  assert.deepEqual(selected.map(item => item.timestamp), [0.5, 0.9]);
});

test('ne sélectionne pas des images sur des mesures étrangères si le coude est indisponible', () => {
  const frames = [
    frame(0.1, { left_knee: 70 }, { trunk_lean_from_vertical_deg: 30 }),
    frame(0.5, { right_knee: 80 }, { trunk_lean_from_vertical_deg: 45 })
  ];
  assert.deepEqual(selectTargetedPoseKeyframes(frames, ['Coude'], 8), []);
});

test('ne fabrique pas de ciblage lorsque le critère est absent ou inconnu', () => {
  const frames = [frame(0.1, { left_elbow: 100 }), frame(0.5, { left_elbow: 130 })];
  assert.deepEqual(selectTargetedPoseKeyframes(frames, [], 8), []);
  assert.deepEqual(selectTargetedPoseKeyframes(frames, ['Raquette'], 8), []);
});

test('un critère genou utilise les mesures du genou, pas celles du coude', () => {
  const frames = [
    frame(0.1, { left_elbow: 170, left_knee: 90 }),
    frame(0.5, { left_elbow: 30, left_knee: 140 })
  ];
  const selected = selectTargetedPoseKeyframes(frames, ['Flexion du genou'], 1);
  assert.deepEqual(selected.map(item => item.timestamp), [0.5]);
});


test('un critère nommé simplement Coude active uniquement le ciblage du coude dominant', () => {
  const spec = getTargetedOverlaySpec(['Coude'], 'right');
  assert.deepEqual(spec.angleTriplets.map(item => item.key), ['right_elbow']);
  assert.deepEqual(spec.segments, [[12, 14], [14, 16]]);
  assert.equal(spec.highlightFeet, false);
  assert.equal(spec.highlightTrunk, false);
  assert.deepEqual(spec.labels, ['Coude']);
});

test('un libellé contenant le mot coude reconnaît le critère sans activer les autres zones', () => {
  const spec = getTargetedOverlaySpec(['Observation du coude dominant'], 'right');
  assert.deepEqual(spec.angleTriplets.map(item => item.key), ['right_elbow']);
  assert.equal(spec.highlightFeet, false);
  assert.equal(spec.highlightTrunk, false);
});

test('le critère exact Coude sélectionne selon son angle mesuré', () => {
  const frames = [
    frame(0.1, { right_elbow: 95 }),
    frame(0.5, { right_elbow: 145 }),
    frame(0.9, { right_elbow: 110 })
  ];
  const selected = selectTargetedPoseKeyframes(frames, ['Coude'], 1);
  assert.deepEqual(selected.map(item => item.timestamp), [0.5]);
});

test('une observation de position du coude ne se transforme pas en mesure d angle', () => {
  const frames = [frame(0.1, { right_elbow: 95 }), frame(0.5, { right_elbow: 145 })];
  assert.deepEqual(selectTargetedPoseKeyframes(frames, ['Position du coude'], 8), []);
});

test('les libellés courts Genou, Appuis, Tronc et Bassin activent uniquement leur zone', () => {
  const knee = getTargetedOverlaySpec(['Genou']);
  assert.deepEqual(knee.angleTriplets.map(item => item.key), ['left_knee', 'right_knee']);
  const feet = getTargetedOverlaySpec(['Appuis']);
  assert.equal(feet.highlightFeet, true);
  assert.equal(feet.highlightTrunk, false);
  const trunk = getTargetedOverlaySpec(['Tronc']);
  assert.equal(trunk.highlightTrunk, true);
  assert.equal(trunk.highlightFeet, false);
  const pelvis = getTargetedOverlaySpec(['Bassin']);
  assert.equal(pelvis.highlightPelvisLine, true);
  assert.equal(pelvis.highlightFeet, false);
});


test('bras libre selects keyframes from the non-dominant arm landmarks', () => {
  const makePoseFrame = (timestamp, leftVisibility, rightVisibility) => {
    const landmarks = Array.from({ length: 33 }, () => ({ visibility: 0.1 }));
    for (const index of [11, 13, 15]) landmarks[index] = { visibility: leftVisibility };
    for (const index of [12, 14, 16]) landmarks[index] = { visibility: rightVisibility };
    return { ...frame(timestamp), landmarks };
  };
  const frames = [
    makePoseFrame(0.1, 0.2, 0.95),
    makePoseFrame(0.5, 0.95, 0.2),
  ];
  const selected = selectTargetedPoseKeyframes(frames, ['Bras libre'], 1, 'right');
  assert.deepEqual(selected.map(item => item.timestamp), [0.5]);
});

test('bras non dominant follows the opposite side for a left-handed player too', () => {
  const landmarks = Array.from({ length: 33 }, () => ({ visibility: 0.1 }));
  for (const index of [11, 13, 15]) landmarks[index] = { visibility: 0.2 };
  for (const index of [12, 14, 16]) landmarks[index] = { visibility: 0.95 };
  const selected = selectTargetedPoseKeyframes(
    [{ ...frame(0.5), landmarks }],
    ['Bras non dominant'],
    1,
    'left'
  );
  assert.equal(selected.length, 1);
  assert.equal(selected[0].timestamp, 0.5);
});


test('poignet cible le poignet dominant sans afficher un angle de coude', () => {
  const spec = getTargetedOverlaySpec(['Poignet'], 'right');
  assert.equal(spec.highlightWrist, true);
  assert.equal(spec.wristSide, 'right');
  assert.deepEqual(spec.segments, [[14, 16]]);
  assert.deepEqual(spec.angleTriplets, []);
  assert.deepEqual(spec.labels, ['Poignet']);
});

test('poignet gaucher cible le poignet gauche et aucune mesure non demandée', () => {
  const spec = getTargetedOverlaySpec(['Poignet'], 'left');
  assert.equal(spec.highlightWrist, true);
  assert.equal(spec.wristSide, 'left');
  assert.deepEqual(spec.segments, [[13, 15]]);
  assert.deepEqual(spec.angleTriplets, []);
});


test('raquette, lancer et contact ne sélectionnent pas des images sur la seule visibilité du bras', () => {
  const landmarks = Array.from({ length: 33 }, () => ({ visibility: 0.99 }));
  const frames = [0.1, 0.5, 0.9].map(timestamp => ({
    ...frame(timestamp),
    landmarks
  }));
  for (const criterion of ['Raquette', 'Lancer de balle', 'Point de contact', 'Balle']) {
    assert.deepEqual(selectTargetedPoseKeyframes(frames, [criterion], 8), [], criterion);
  }
});

test('poignet utilise uniquement la visibilité du coude et du poignet du côté dominant', () => {
  const makeFrame = (timestamp, rightVisibility, leftVisibility) => {
    const landmarks = Array.from({ length: 33 }, () => ({ visibility: 0.1 }));
    for (const index of [14, 16]) landmarks[index] = { visibility: rightVisibility };
    for (const index of [13, 15]) landmarks[index] = { visibility: leftVisibility };
    return { ...frame(timestamp), landmarks };
  };
  const frames = [makeFrame(0.1, 0.2, 0.99), makeFrame(0.5, 0.99, 0.2)];
  const selected = selectTargetedPoseKeyframes(frames, ['Poignet'], 1, 'right');
  assert.deepEqual(selected.map(item => item.timestamp), [0.5]);
});


test('premier pas, split-step et équilibre restent ciblés sur les appuis', () => {
  const makeFrame = (timestamp, feetVisibility, armVisibility) => {
    const landmarks = Array.from({ length: 33 }, () => ({ visibility: 0.1 }));
    for (const index of [23, 24, 25, 26, 27, 28, 31, 32]) landmarks[index] = { visibility: feetVisibility };
    for (const index of [11, 12, 13, 14, 15, 16]) landmarks[index] = { visibility: armVisibility };
    return { ...frame(timestamp), landmarks };
  };
  const frames = [makeFrame(0.1, 0.2, 0.99), makeFrame(0.5, 0.99, 0.2)];
  for (const criterion of ['Premier pas', 'Split-step', 'Équilibre']) {
    const selected = selectTargetedPoseKeyframes(frames, [criterion], 1);
    assert.deepEqual(selected.map(item => item.timestamp), [0.5], criterion);
  }
});

test('un critère inconnu ne sélectionne pas une image sur la visibilité générale du squelette', () => {
  const landmarks = Array.from({ length: 33 }, () => ({ visibility: 0.99 }));
  const frames = [{ ...frame(0.5), landmarks }];
  assert.deepEqual(selectTargetedPoseKeyframes(frames, ['Critère inconnu'], 3), []);
});


test('les images-clés restent synchronisées avec une observation réelle et une annotation JPEG valide', () => {
  const valid = frame(0.5, { right_elbow: 142 });
  const untracked = { ...frame(0.7, { right_elbow: 179 }), tracking_status: 'lost' };
  const missingOverlay = { ...frame(0.9, { right_elbow: 175 }), overlay_data_url: '' };
  const invalidTimestamp = { ...frame(1.1, { right_elbow: 170 }), timestamp: NaN };
  const selected = selectTargetedPoseKeyframes(
    [untracked, missingOverlay, valid, invalidTimestamp],
    ['Coude'],
    3
  );
  assert.deepEqual(selected.map(item => item.timestamp), [0.5]);
  assert.equal(selected[0], valid);
});

test('un critère mesurable ne récupère pas la visibilité d’un autre critère quand sa mesure manque', () => {
  const frames = [
    { ...frame(0.1, {}, { right_elbow_height_relative_to_shoulder_ratio: 0.4 }), landmarks: Array.from({ length: 33 }, () => ({ visibility: 0.99 })) },
    { ...frame(0.5, {}, {}), landmarks: Array.from({ length: 33 }, () => ({ visibility: 0.99 })) }
  ];
  const selected = selectTargetedPoseKeyframes(frames, ['Hauteur du coude'], 3);
  assert.deepEqual(selected.map(item => item.timestamp), [0.1]);
});

test('trois images-clés couvrent le début, le milieu et la fin sans utiliser de frames perdus', () => {
  const frames = Array.from({ length:  9 }, (_, index) => {
    const timestamp = index * 0.4;
    return index === 4
      ? { ...frame(timestamp, { right_elbow: 179 }), tracking_status: 'lost' }
      : frame(timestamp, { right_elbow: 90 + index * 8 });
  });
  const selected = selectTargetedPoseKeyframes(frames, ['Angle du coude'], 3);
  assert.equal(selected.length, 3);
  assert.ok(selected[0].timestamp < 1.2);
  assert.ok(selected[1].timestamp >= 1.2 && selected[1].timestamp < 2.4);
  assert.ok(selected[2].timestamp >= 2.4);
  assert.ok(selected.every(item => item.tracking_status === 'tracked'));
  assert.ok(selected[1].timestamp - selected[0].timestamp >= 0.25);
  assert.ok(selected[2].timestamp - selected[1].timestamp >= 0.25);
});
