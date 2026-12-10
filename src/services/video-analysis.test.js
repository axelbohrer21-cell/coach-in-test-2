import test from 'node:test';
import assert from 'node:assert/strict';
import { saveLocalVideoAnalysis } from './video-analysis.js';
import { syntheticVideoFixtures } from '../domain/video-analysis-synthetic-fixtures.js';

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

test('persists le rapport local via le mécanisme de sauvegarde sécurisé injecté', async () => {
  let savedPatch, savedColumns;
  const previousResult = { local_request: { theme: 'Service', criterion_id: 'serve-1' } };
  const report = await saveLocalVideoAnalysis({
    patchAnalysis: async (patch, columns) => {
      savedPatch = patch;
      savedColumns = columns;
      const merged = patch(previousResult);
      assert.deepEqual(merged.local_request, previousResult.local_request);
    },
    poseAnalysis: poseFromFixture(syntheticVideoFixtures.serve),
    context: { strokeType: 'serve', theme: 'Service', criterionId: 'serve-1' }
  });
  assert.equal(savedColumns.status, 'completed');
  assert.equal(savedColumns.model_name, 'MediaPipe Pose Landmarker Lite · local');
  assert.equal(report.video_segmentation.stroke_type, 'serve');
  assert.equal(typeof savedPatch, 'function');
});

test('refuse une pose insuffisante sans appeler la sauvegarde', async () => {
  let called = false;
  await assert.rejects(() => saveLocalVideoAnalysis({
    patchAnalysis: async () => { called = true; },
    poseAnalysis: { available: false, reason: 'Aucun corps détecté.' }
  }), /Aucun corps détecté/);
  assert.equal(called, false);
});

test('refuse un mécanisme de sauvegarde absent', async () => {
  await assert.rejects(() => saveLocalVideoAnalysis({
    poseAnalysis: poseFromFixture(syntheticVideoFixtures.forehand)
  }), /sauvegarde du bilan/);
});
