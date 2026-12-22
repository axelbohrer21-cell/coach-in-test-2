import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTargetedVideoEvidence, segmentGesturePhases, describeTargetedKeyframeCriterion } from './video-target-analysis.js';
import { getTargetedOverlaySpec } from './video-pose.js';

function frames(count = 8) {
  return Array.from({ length: count }, (_, index) => {
    const x = index < 4 ? index * 0.02 : 0.08 + (index - 4) * 0.12;
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
    landmarks[11] = { x: 0.42, y: 0.32, visibility: 0.95 };
    landmarks[12] = { x: 0.58, y: 0.32, visibility: 0.95 };
    landmarks[23] = { x: 0.45, y: 0.55, visibility: 0.95 };
    landmarks[24] = { x: 0.55, y: 0.55, visibility: 0.95 };
    landmarks[16] = { x, y: 0.4, visibility: 0.95 };
    return {
      timestamp: index * 0.1,
      tracking_status: 'tracked',
      visibility: 0.9,
      landmarks,
      joint_angles: { right_elbow: 110 + index, left_elbow: 95 },
      frame_metrics: {
        shoulder_tilt_deg: { mean: 7, valid_samples: 8 },
        left_knee_flexion_proxy_deg: 35,
        right_knee_flexion_proxy_deg: 42,
        trunk_lean_from_vertical_deg: 9,
      },
    };
  });
}

test('segments phases from dominant wrist motion without claiming ball contact', () => {
  const result = segmentGesturePhases(frames());
  assert.equal(result.available, true);
  assert.equal(result.phases.length, 3);
  assert.equal(result.impact_detection, 'not_detected');
  assert.match(result.note, /Aucun contact raquette-balle n’est détecté/);
});

test('refuses phase segmentation when the dominant wrist is not visible', () => {
  const hidden = frames().map(frame => ({ ...frame, landmarks: frame.landmarks.map((point, index) => index === 16 ? { ...point, visibility: 0.1 } : point) }));
  assert.equal(segmentGesturePhases(hidden).available, false);
});

test('returns measured context only for supported indicators and manual review otherwise', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(),
    summary: { metrics: { shoulder_tilt_deg: { mean: 7, min: 2, max: 11, valid_samples: 8 } } },
  }, { strokeType: 'forehand', indicators: ['Angle du coude', 'Hauteur du point de contact', 'Préparation de la raquette'] });
  assert.equal(result.indicators.length, 3);
  assert.equal(result.indicators[0].status, 'measured_context_only');
  assert.equal(result.indicators[1].status, 'coach_visual_review_required');
  assert.equal(result.indicators[2].status, 'coach_visual_review_required');
  assert.ok(result.indicators[0].measurements.some(item => item.key === 'right_elbow'));
  assert.ok(result.indicators[0].phase_evidence.length > 0);
  assert.ok(result.indicators[0].phase_evidence.every(phase => phase.measurements.length > 0));
});

test('keeps axial shoulder and pelvis rotation for coach review while measuring apparent replacement path', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(),
    summary: { metrics: {
      shoulder_tilt_deg: { mean: 4, min: 1, max: 8, valid_samples: 8 },
      pelvis_tilt_deg: { mean: 3, min: 0, max: 6, valid_samples: 8 },
      body_center_path_image_ratio: { total: 0.42, valid_samples: 8 },
    } },
  }, { indicators: ['Rotation des épaules', 'Rotation du bassin', 'Replacement'] });
  assert.equal(result.indicators[0].status, 'coach_visual_review_required');
  assert.equal(result.indicators[0].measurements.length, 0);
  assert.equal(result.indicators[1].status, 'coach_visual_review_required');
  assert.equal(result.indicators[1].measurements.length, 0);
  assert.equal(result.indicators[2].measurements[0].total, 0.42);
});


test('criterion metrics ignore values attached to untracked or identity-uncertain frames', () => {
  const reliable = frames(4);
  const unreliable = {
    ...reliable[0],
    timestamp: 0.45,
    tracking_status: 'identity_uncertain',
    frame_metrics: { right_elbow_interior_angle_deg: 179 },
    joint_angles: { right_elbow: 179 },
  };
  const result = buildTargetedVideoEvidence({
    frames: [...reliable, unreliable],
  }, { indicators: ['Angle du coude'] });
  const elbow = result.indicators[0];
  assert.equal(elbow.status, 'measured_context_only');
  assert.ok(elbow.measurements.every(item => item.mean !== 179));
});

test('handles empty pose and empty indicator lists safely', () => {
  const result = buildTargetedVideoEvidence({ available: false, frames: [] }, { indicators: [] });
  assert.equal(result.indicators.length, 0);
  assert.equal(result.phases.available, false);
});

test('shows dominant elbow position without presenting an unrequested elbow angle', () => {
  const right = getTargetedOverlaySpec(['Position du coude'], 'right');
  assert.deepEqual(right.segments, [[12, 14], [14, 16]]);
  assert.equal(right.angleTriplets.length, 0);
  const left = getTargetedOverlaySpec(['Position du coude'], 'left');
  assert.deepEqual(left.segments, [[11, 13], [13, 15]]);
  assert.equal(left.angleTriplets.length, 0);
});

test('draws the elbow angle only when elbow angle is the selected indicator', () => {
  const spec = getTargetedOverlaySpec(['Angle du coude'], 'right');
  assert.equal(spec.angleTriplets[0].key, 'right_elbow');
});

test('draws the shoulder-to-elbow angle for an arm-trunk indicator', () => {
  const spec = getTargetedOverlaySpec(['Angle bras-tronc'], 'right');
  assert.deepEqual(spec.angleTriplets[0], { a: 24, b: 12, c: 14, key: 'right_arm_torso' });
});

test('renders a distinct shoulder-level reference for elbow-height observations', () => {
  const spec = getTargetedOverlaySpec(['Hauteur du coude'], 'right');
  assert.equal(spec.highlightElbowHeight, true);
  assert.equal(spec.elbowHeightSide, 'right');
  assert.deepEqual(spec.segments, [[12, 14], [14, 16]]);
  assert.equal(spec.angleTriplets.length, 0);
});

test('targets shoulder and pelvis reference lines without claiming 3D rotation', () => {
  const shoulders = getTargetedOverlaySpec(['Rotation des épaules']);
  assert.equal(shoulders.highlightShoulderLine, true);
  const pelvis = getTargetedOverlaySpec(['Rotation du bassin']);
  assert.equal(pelvis.highlightPelvisLine, true);
});

test('measures elbow height separately from elbow flexion and maps leg extension', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(),
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 118, min: 110, max: 125, valid_samples: 8 },
      right_elbow_height_relative_to_shoulder_ratio: { mean: 0.18, min: 0.1, max: 0.25, valid_samples: 8 },
      left_knee_flexion_proxy_deg: { mean: 34, min: 29, max: 41, valid_samples: 8 },
      right_knee_flexion_proxy_deg: { mean: 37, min: 30, max: 43, valid_samples: 8 },
    } },
  }, { indicators: ['Hauteur du coude', 'Extension des jambes'] });
  assert.equal(result.indicators[0].status, 'measured_context_only');
  assert.equal(result.indicators[0].measurements[0].key, 'right_elbow_height_relative_to_shoulder_ratio');
  assert.equal(result.indicators[1].status, 'measured_context_only');
});

test('a summary with fewer than three valid observations cannot create a measured indicator', () => {
  const result = buildTargetedVideoEvidence({
    frames: [
      { tracking_status: 'tracked', visibility: 1, joint_angles: { right_elbow_interior_angle_deg: 118 } },
      { tracking_status: 'tracked', visibility: 1, joint_angles: { right_elbow_interior_angle_deg: 122 } },
      { tracking_status: 'lost', visibility: 0, joint_angles: { right_elbow_interior_angle_deg: 90 } },
    ],
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 110, min: 90, max: 122, valid_samples: 2 }
    } }
  }, { indicators: ['Coude'] });
  assert.equal(result.indicators[0].status, 'coach_visual_review_required');
  assert.equal(result.indicators[0].measurements.length, 0);
  assert.equal(result.manual_review_indicators, 1);
});

test('requires visual review for elbow position when no matching metric exists', () => {
  const result = buildTargetedVideoEvidence({ frames: frames() }, { indicators: ['Position du coude'] });
  assert.equal(result.indicators[0].status, 'coach_visual_review_required');
  assert.equal(result.indicators[0].measurements.length, 0);
});

test('does not draw a false racket-ball contact annotation for an unmeasurable indicator', () => {
  const spec = getTargetedOverlaySpec(['Hauteur du point de contact', 'Trajectoire de la raquette']);
  assert.deepEqual(spec.segments, []);
  assert.equal(spec.angleTriplets.length, 0);
});


test('keyframe observations remain criterion-specific and avoid unsupported normative judgments', () => {
  const above = describeTargetedKeyframeCriterion('Hauteur du coude', {
    right_elbow_height_relative_to_shoulder_ratio: 0.12,
    right_elbow_interior_angle_deg: 91
  }, 'right');
  assert.equal(above.status, 'descriptive_2d');
  assert.match(above.observation, /au-dessus du niveau apparent de l’épaule/);
  assert.doesNotMatch(above.observation, /angle du coude/i);
  assert.doesNotMatch(above.observation, /trop haut/i);

  const below = describeTargetedKeyframeCriterion('Hauteur du coude', {
    right_elbow_height_relative_to_shoulder_ratio: -0.08
  }, 'right');
  assert.match(below.observation, /en dessous du niveau apparent de l’épaule/);

  const unavailable = describeTargetedKeyframeCriterion('Position du coude', {}, 'right');
  assert.equal(unavailable.status, 'not_observable');
});

test('bare elbow criterion describes only its measured elbow angle on a keyframe', () => {
  const result = describeTargetedKeyframeCriterion('Coude', {
    right_elbow_interior_angle_deg: 121,
    right_knee_flexion_proxy_deg: 38,
  }, 'right');
  assert.equal(result.status, 'descriptive_2d');
  assert.match(result.observation, /Angle apparent du coude : 121\.0°/);
  assert.doesNotMatch(result.observation, /genou/i);
});

test('short criterion labels resolve only their matching evidence metrics', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(),
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 121, min: 115, max: 128, valid_samples: 8 },
      left_knee_flexion_proxy_deg: { mean: 32, min: 28, max: 37, valid_samples: 8 },
      right_knee_flexion_proxy_deg: { mean: 39, min: 34, max: 44, valid_samples: 8 },
      stance_width_to_body_height_ratio: { mean: 0.62, min: 0.55, max: 0.7, valid_samples: 8 },
      trunk_lean_from_vertical_deg: { mean: 11, min: 8, max: 14, valid_samples: 8 },
      body_center_path_image_ratio: { total: 0.31, valid_samples: 8 },
    } },
  }, { indicators: ['Coude', 'Genou', 'Appuis', 'Tronc', 'Replacement'] });
  assert.deepEqual(result.indicators.map(item => item.status), Array(5).fill('measured_context_only'));
  assert.ok(result.indicators[0].measurements.every(item => item.key.includes('elbow')));
  assert.ok(result.indicators[1].measurements.every(item => item.key.includes('knee')));
  assert.deepEqual(result.indicators[2].measurements.map(item => item.key), ['stance_width_to_body_height_ratio']);
  assert.deepEqual(result.indicators[3].measurements.map(item => item.key), ['trunk_lean_from_vertical_deg']);
  assert.deepEqual(result.indicators[4].measurements.map(item => item.key), ['body_center_path_image_ratio']);
});

test('rejects aggregate metrics without three declared valid samples and recomputes from tracked frames', () => {
  const sourceFrames = frames(4);
  const result = buildTargetedVideoEvidence({
    frames: sourceFrames,
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 179, min: 179, max: 179 },
    } },
  }, { indicators: ['Angle du coude'] });
  const elbow = result.indicators[0].measurements.find(item => item.key === 'right_elbow');
  assert.equal(elbow.valid_samples, 4);
  assert.notEqual(elbow.mean, 179);
});

test('rejects aggregate metrics whose declared valid sample count is below the minimum', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(4),
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 179, min: 179, max: 179, valid_samples: 2 },
    } },
  }, { indicators: ['Angle du coude'] });
  const elbow = result.indicators[0].measurements.find(item => item.key === 'right_elbow');
  assert.equal(elbow.valid_samples, 4);
  assert.notEqual(elbow.mean, 179);
});


test('short keyframe criteria describe only directly measured genou, appuis and tronc values', () => {
  const knee = describeTargetedKeyframeCriterion('Genou', {
    left_knee_flexion_proxy_deg: 42,
    right_knee_flexion_proxy_deg: 51,
    right_elbow_interior_angle_deg: 122,
  });
  assert.equal(knee.status, 'descriptive_2d');
  assert.match(knee.observation, /gauche 42\.0° · droit 51\.0°/);
  assert.doesNotMatch(knee.observation, /coude/i);

  const feet = describeTargetedKeyframeCriterion('Appuis', {
    stance_width_to_body_height_ratio: 0.58,
    trunk_lean_from_vertical_deg: 13,
  });
  assert.equal(feet.status, 'descriptive_2d');
  assert.match(feet.observation, /Écartement relatif des appuis/);
  assert.doesNotMatch(feet.observation, /tronc/i);

  const trunk = describeTargetedKeyframeCriterion('Tronc', {
    trunk_lean_from_vertical_deg: 13,
    stance_width_to_body_height_ratio: 0.58,
  });
  assert.equal(trunk.status, 'descriptive_2d');
  assert.match(trunk.observation, /Inclinaison apparente du tronc : 13\.0°/);
  assert.doesNotMatch(trunk.observation, /appuis/i);
});

test('replacement path is reported as cumulative apparent image displacement, never as speed or field distance', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(),
    summary: { metrics: {
      body_center_path_image_ratio: { total: 0.31, valid_samples: 8, observed_segments: 7 },
    } },
  }, { indicators: ['Replacement'] });
  const item = result.indicators[0];
  assert.equal(item.status, 'measured_context_only');
  assert.match(item.measurement_summary, /0,310 \(ratio image cumulé\)/);
  assert.match(item.measurement_summary, /ni une distance terrain ni une vitesse/);
  assert.doesNotMatch(item.measurement_summary, /moyenne non disponible/);
});

test('bassin and replacement keyframes do not present clip-level trajectory as an instantaneous measure', () => {
  for (const criterion of ['Bassin', 'Replacement', 'Déplacement']) {
    const result = describeTargetedKeyframeCriterion(criterion, {
      pelvis_tilt_deg: 8,
      body_center_path_image_ratio: 0.31,
    });
    assert.equal(result.status, 'not_observable');
  }
});

test('stance and displacement descriptions remain limited to observed image-plane ratios', () => {
  const stance = describeTargetedKeyframeCriterion('Placement des appuis', {
    stance_width_to_body_height_ratio: 0.82
  });
  assert.equal(stance.status, 'descriptive_2d');
  assert.match(stance.observation, /Écartement relatif des appuis dans l’image/);
  assert.doesNotMatch(stance.observation, /stabilité|force|distance terrain|vitesse/i);
  const missingStance = describeTargetedKeyframeCriterion('Placement des appuis', {});
  assert.equal(missingStance.status, 'not_observable');
  // Cumulative clip displacement is not an instantaneous keyframe measurement.
  const displacement = describeTargetedKeyframeCriterion('Déplacement', {
    body_center_path_image_ratio: 0.31
  });
  assert.equal(displacement.status, 'not_observable');
  const missingDisplacement = describeTargetedKeyframeCriterion('Déplacement', {});
  assert.equal(missingDisplacement.status, 'not_observable');
});

test('shoulder and pelvis inclination never fall through to a trunk angle measurement', () => {
  const values = {
    shoulder_tilt_deg: 17,
    pelvis_tilt_deg: 12,
    trunk_lean_from_vertical_deg: 24,
    shoulder_pelvis_tilt_difference_deg: 9,
  };
  for (const criterion of [
    'Épaule', 'Orientation des épaules', 'Rotation des épaules', 'Inclinaison des épaules',
    'Bassin', 'Rotation du bassin', 'Inclinaison du bassin'
  ]) {
    const result = describeTargetedKeyframeCriterion(criterion, values);
    assert.equal(result.status, 'not_observable', criterion);
    assert.match(result.technical_note, /ne permet pas de conclure à une rotation/);
  }
  const trunk = describeTargetedKeyframeCriterion('Inclinaison du tronc', values);
  assert.equal(trunk.status, 'descriptive_2d');
  assert.match(trunk.observation, /24.0°/);
});


test('keyframe descriptions never fall back to the non-dominant arm when the dominant side is missing', () => {
  const rightMissing = describeTargetedKeyframeCriterion('Coude', {
    left_elbow_interior_angle_deg: 94,
  }, 'right');
  assert.equal(rightMissing.status, 'not_observable');

  const leftMissing = describeTargetedKeyframeCriterion('Coude', {
    right_elbow_interior_angle_deg: 126,
  }, 'left');
  assert.equal(leftMissing.status, 'not_observable');

  const rightArmMissing = describeTargetedKeyframeCriterion('Angle bras-tronc', {
    left_arm_torso: 41,
  }, 'right');
  assert.equal(rightArmMissing.status, 'not_observable');

  const leftHeightMissing = describeTargetedKeyframeCriterion('Hauteur du coude', {
    right_elbow_height_relative_to_shoulder_ratio: 0.12,
  }, 'left');
  assert.equal(leftHeightMissing.status, 'not_observable');
});


test('pelvis rotation guidance does not fall through to shoulder rotation advice', () => {
  const result = buildTargetedVideoEvidence({ frames: frames() }, {
    indicators: ['Rotation du bassin'],
  });
  assert.match(result.indicators[0].improvement_focus, /coordination du bassin/);
  assert.doesNotMatch(result.indicators[0].improvement_focus, /orientation apparente des épaules/);
});


test('wrist, racket, toss and contact never inherit body measurements as automatic evidence', () => {
  const pose = {
    frames: frames(),
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 121, min: 110, max: 132, valid_samples: 8 },
      trunk_lean_from_vertical_deg: { mean: 8, min: 4, max: 12, valid_samples: 8 },
      body_center_path_image_ratio: { total: 0.3, valid_samples: 8 },
    } },
  };
  const labels = ['Poignet', 'Raquette', 'Lancer de balle', 'Point de contact'];
  const result = buildTargetedVideoEvidence(pose, { indicators: labels });
  for (const item of result.indicators) {
    assert.equal(item.status, 'coach_visual_review_required', item.indicator);
    assert.equal(item.measurements.length, 0, item.indicator);
  }
  assert.match(result.indicators[0].improvement_focus, /poignet/);
  assert.match(result.indicators[1].improvement_focus, /raquette/);
  assert.match(result.indicators[2].improvement_focus, /lancer/);
  assert.match(result.indicators[3].improvement_focus, /contact/);
});


test('free-arm guidance stays on the non-dominant arm and never borrows dominant elbow evidence', () => {
  const pose = {
    frames: frames(),
    summary: { metrics: {
      right_elbow_interior_angle_deg: { mean: 121, min: 110, max: 132, valid_samples: 8 },
    } },
  };
  for (const indicator of ['Bras libre', 'Bras non dominant']) {
    const item = buildTargetedVideoEvidence(pose, { indicators: [indicator] }).indicators[0];
    assert.equal(item.status, 'coach_visual_review_required');
    assert.equal(item.measurements.length, 0);
    assert.match(item.improvement_focus, /bras non dominant/);
    assert.doesNotMatch(item.improvement_focus, /angle du bras/);
  }
});


test('knee angle and extension labels resolve only to knee evidence', () => {
  const pose = {
    frames: frames(),
    summary: { metrics: {
      left_knee_flexion_proxy_deg: { mean: 38, min: 25, max: 52, valid_samples: 8 },
      right_knee_flexion_proxy_deg: { mean: 44, min: 30, max: 58, valid_samples: 8 },
      right_elbow_interior_angle_deg: { mean: 121, min: 110, max: 132, valid_samples: 8 },
      trunk_lean_from_vertical_deg: { mean: 8, min: 4, max: 12, valid_samples: 8 },
    } },
  };
  for (const indicator of ['Angle du genou', 'Extension du genou']) {
    const item = buildTargetedVideoEvidence(pose, { indicators: [indicator] }).indicators[0];
    assert.equal(item.status, 'measured_context_only');
    assert.deepEqual(item.measurements.map(metric => metric.key).sort(), [
      'left_knee_flexion_proxy_deg', 'right_knee_flexion_proxy_deg',
    ]);
  }
});


test('hauteur du coude ne conserve que la mesure du côté dominant', () => {
  const result = buildTargetedVideoEvidence({
    frames: frames(),
    summary: { metrics: {
      left_elbow_height_relative_to_shoulder_ratio: { mean: 0.4, min: 0.3, max: 0.5, valid_samples: 8 },
      right_elbow_height_relative_to_shoulder_ratio: { mean: 0.2, min: 0.1, max: 0.3, valid_samples: 8 },
    } },
  }, { handedness: 'right', indicators: ['Hauteur du coude'] });
  assert.deepEqual(result.indicators[0].measurements.map(item => item.key), [
    'right_elbow_height_relative_to_shoulder_ratio'
  ]);
});
