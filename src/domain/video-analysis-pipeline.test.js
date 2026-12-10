import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalVideoAnalysis } from './video-analysis-pipeline.js';
import { syntheticVideoFixtures } from './video-analysis-synthetic-fixtures.js';

function poseFromFixture(fixture) {
  return {
    available: true,
    frames: fixture.frames,
    summary: {
      samples_requested: fixture.frames.length,
      mean_visibility: fixture.frames.reduce((sum, frame) => sum + frame.visibility, 0) / fixture.frames.length,
      metrics: {}
    }
  };
}

test('pipeline local produit rapport, segmentation et validation coach sans persistance', () => {
  const input = poseFromFixture(syntheticVideoFixtures.forehand);
  const result = buildLocalVideoAnalysis(input, {
    strokeType: 'forehand',
    theme: 'Technique',
    objective: 'Construction du coup droit',
    criterionId: 'criterion-1',
    criterionLabel: 'Régularité coup droit',
    subtheme: 'Régularité'
  });

  assert.equal(result.local_pipeline.persistence_performed, false);
  assert.equal(result.local_pipeline.requires_coach_review, true);
  assert.equal(result.local_analysis.criterion_label, 'Régularité coup droit');
  assert.equal(result.pose_analysis.frames.length, input.frames.length);
  assert.equal(result.video_segmentation.stroke_type, 'forehand');
  assert.ok(Array.isArray(result.video_segmentation.segments));
  assert.ok(result.coach_checklist.every(item => item.status === 'to_review'));
});

test('pipeline ne fabrique pas de phases pour une séquence immobile', () => {
  const result = buildLocalVideoAnalysis(poseFromFixture(syntheticVideoFixtures.stationary), {
    strokeType: 'general'
  });
  assert.equal(result.video_segmentation.available, false);
  assert.deepEqual(result.video_segmentation.segments, []);
});

test('pipeline conserve un résultat exploitable même si la pose est indisponible', () => {
  const result = buildLocalVideoAnalysis({ available: false, reason: 'Aucun corps détecté.' }, {});
  assert.equal(result.pose_analysis.available, false);
  assert.equal(result.local_pipeline.requires_coach_review, true);
  assert.equal(result.video_segmentation.available, false);
  assert.match(result.summary, /n’a pas détecté suffisamment de repères/);
});

test('pipeline ne modifie pas les données de pose reçues', () => {
  const input = poseFromFixture(syntheticVideoFixtures.serve);
  const before = JSON.stringify(input);
  buildLocalVideoAnalysis(input, { strokeType: 'serve', theme: 'Service' });
  assert.equal(JSON.stringify(input), before);
});
