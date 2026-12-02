import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVideoPedagogicalGuide } from './video-diagnostic.js';

test('builds a distinct service protocol with four ordered teaching phases', () => {
  const guide = buildVideoPedagogicalGuide({
    strokeType: 'serve',
    handedness: 'left',
    cameraView: 'side',
    criterionLabel: 'Lancer latéral prononcé',
    frameCount: 24,
    poseSummary: { frames_detected: 24, samples_requested: 40, mean_visibility: .84, metrics: {} }
  });
  assert.equal(guide.strokeLabel, 'Service');
  assert.equal(guide.handednessLabel, 'Gaucher');
  assert.equal(guide.selectedCriterion, 'Lancer latéral prononcé');
  assert.equal(guide.phaseGuide.length, 4);
  assert.equal(guide.phaseGuide[0].label, 'Position de départ et lancer');
  assert.equal(guide.phaseGuide[3].label, 'Réception et enchaînement');
  assert.equal(guide.captureQuality.level, 'good');
});

test('does not confuse detection quality with technical quality', () => {
  const guide = buildVideoPedagogicalGuide({
    strokeType: 'forehand',
    cameraView: 'front',
    poseSummary: { frames_detected: 18, samples_requested: 24, mean_visibility: .9 }
  });
  assert.match(guide.captureQuality.reasons.join(' '), /pas pour valider seuls une correction technique/);
  assert.match(guide.evidenceRules.join(' '), /pas automatiquement une amélioration/);
});

test('describes the real local sampling cadence without claiming frame-perfect timing', () => {
  const guide = buildVideoPedagogicalGuide({ strokeType: 'forehand' });
  const timingRule = guide.evidenceRules.find(rule => rule.startsWith('Timing du geste :'));
  assert.match(timingRule, /jusqu’à 10 instants par seconde/);
  assert.match(timingRule, /120 échantillons/);
  assert.match(timingRule, /ne traite pas chaque image encodée/);
  assert.doesNotMatch(timingRule, /4 images par seconde/);
});

test('downgrades weak capture and provides concrete retake evidence', () => {
  const guide = buildVideoPedagogicalGuide({
    strokeType: 'return',
    cameraView: 'unknown',
    poseSummary: { frames_detected: 3, samples_requested: 30, mean_visibility: .3 }
  });
  assert.equal(guide.captureQuality.level, 'insufficient');
  assert.ok(guide.captureQuality.reasons.length >= 2);
  assert.match(guide.cameraAdvice, /Angle non renseigné/);
});

test('keeps anatomical left/right distinct from forehand/backhand side', () => {
  const guide = buildVideoPedagogicalGuide({
    strokeType: 'backhand',
    handedness: 'right',
    cameraView: 'rear'
  });
  assert.match(guide.handednessNote, /côtés anatomiques/);
  assert.match(guide.handednessNote, /effet miroir/);
});

test('does not report metrics as usable without four valid samples', () => {
  const guide = buildVideoPedagogicalGuide({
    strokeType: 'footwork',
    poseSummary: { metrics: {
      trunk_lean_from_vertical_deg: { valid_samples: 3 },
      stance_width_to_body_height_ratio: { valid_samples: 8 }
    }}
  });
  assert.deepEqual(guide.measurableMetrics, [{ key: 'stance_width_to_body_height_ratio', validSamples: 8 }]);
});

test('unknown shot types use a neutral general protocol, not an invented stroke diagnosis', () => {
  const guide = buildVideoPedagogicalGuide({ strokeType: 'unknown-shot' });
  assert.equal(guide.strokeLabel, 'Geste général');
  assert.match(guide.phaseGuide[0].question, /situation de jeu/);
});

test('accepts the legacy service stroke key used by stored analyses', () => {
  const guide = buildVideoPedagogicalGuide({ strokeType: 'service' });
  assert.equal(guide.strokeLabel, 'Service');
  assert.equal(guide.phaseGuide[0].label, 'Position de départ et lancer');
});

test('includes a repeatable capture checklist and a three-quarter camera interpretation', () => {
  const guide = buildVideoPedagogicalGuide({ strokeType: 'forehand', cameraView: 'three_quarter' });
  assert.equal(guide.captureSetup.length, 5);
  assert.match(guide.captureSetup.join(' '), /même angle/);
  assert.match(guide.cameraAdvice, /Trois-quarts/);
});

test('adapts the coaching cue to a one-handed backhand rather than a generic backhand', () => {
  const guide = buildVideoPedagogicalGuide({ strokeType: 'backhand', subtheme: 'Revers à une main' });
  assert.match(guide.strokeVariantNote, /main libre/);
  assert.match(guide.strokeVariantNote, /deux mains/);
});

test('distinguishes first-serve and second-serve return contexts', () => {
  const first = buildVideoPedagogicalGuide({ strokeType: 'return', criterionLabel: 'Retour sur première balle' });
  const second = buildVideoPedagogicalGuide({ strokeType: 'return', criterionLabel: 'Retour sur deuxième balle' });
  assert.match(first.strokeVariantNote, /vitesse du service/);
  assert.match(second.strokeVariantNote, /prise d’initiative/);
});

test('does not impose a universal elbow angle for the serve', () => {
  const guide = buildVideoPedagogicalGuide({ strokeType: 'serve', criterionLabel: 'Coude haut' });
  assert.match(guide.strokeVariantNote, /aucun angle unique/);
});

test('three-quarter camera guidance does not claim real depth or 3D rotation measurements', () => {
  const guide = buildVideoPedagogicalGuide({
    strokeType: 'forehand',
    cameraView: 'three_quarter'
  });
  assert.match(guide.cameraAdvice, /orientation apparente/);
  assert.match(guide.cameraAdvice, /profondeur réelle/);
  assert.match(guide.cameraAdvice, /rotations 3D ne sont pas mesurées/);
});

test('allows metric comparison only with same stroke, view, handedness, criterion and similar duration', async () => {
  const { assessVideoMetricCompatibility } = await import('./video-diagnostic.js');
  const base = {
    strokeType: 'forehand',
    cameraView: 'side',
    handedness: 'right',
    criterionId: 'criterion-1',
    criterionLabel: 'Régularité coup droit',
    subtheme: 'Coup droit',
    durationSeconds: 8
  };
  assert.equal(assessVideoMetricCompatibility(base, { ...base }).compatible, true);
  assert.equal(assessVideoMetricCompatibility(base, { ...base, cameraView: 'front' }).compatible, false);
  assert.equal(assessVideoMetricCompatibility(base, { ...base, handedness: 'left' }).compatible, false);
  assert.equal(assessVideoMetricCompatibility(base, { ...base, criterionId: 'criterion-2', criterionLabel: 'Variation' }).compatible, false);
  assert.equal(assessVideoMetricCompatibility(base, { ...base, subtheme: 'Revers' }).compatible, false);
  assert.equal(assessVideoMetricCompatibility(base, { ...base, durationSeconds: 13 }).compatible, false);
  assert.equal(assessVideoMetricCompatibility(base, { ...base, cameraView: 'unknown' }).compatible, false);
});
