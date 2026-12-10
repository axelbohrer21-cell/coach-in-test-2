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

function fakeSupabase({ failOnUpdate = 0 } = {}) {
  const updates = [];
  let call = 0;
  const table = {
    update(payload) {
      updates.push(payload);
      call += 1;
      const result = call === failOnUpdate ? { error: new Error('simulated') } : { error: null };
      const query = { eq() { return query; }, then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); } };
      return query;
    }
  };
  return { client: { from(name) { assert.equal(name, 'coach_video_analyses'); return table; } }, updates };
}

test('persists le rapport local en conservant la demande initiale', async () => {
  const { client, updates } = fakeSupabase();
  const previousResult = { local_request: { theme: 'Service', criterion_id: 'serve-1' } };
  const report = await saveLocalVideoAnalysis({
    supabase: client, analysisId: 'analysis-1', coachId: 'coach-1',
    previousResult, poseAnalysis: poseFromFixture(syntheticVideoFixtures.serve),
    context: { strokeType: 'serve', theme: 'Service', criterionId: 'serve-1' }
  });
  assert.equal(updates.length, 2);
  assert.equal(updates[0].status, 'processing');
  assert.equal(updates[1].status, 'completed');
  assert.deepEqual(report.local_request, previousResult.local_request);
  assert.equal(updates[1].analysis_result.video_segmentation.stroke_type, 'serve');
  assert.equal(updates[1].model_name, 'MediaPipe Pose Landmarker Lite · local');
});

test('refuse une pose insuffisante sans changer le statut en traitement', async () => {
  const { client, updates } = fakeSupabase();
  await assert.rejects(() => saveLocalVideoAnalysis({
    supabase: client, analysisId: 'analysis-2', coachId: 'coach-1',
    poseAnalysis: { available: false, reason: 'Aucun corps détecté.' }
  }), /Aucun corps détecté/);
  assert.equal(updates.length, 0);
});

test('marque en échec une sauvegarde finale refusée', async () => {
  const { client, updates } = fakeSupabase({ failOnUpdate: 2 });
  await assert.rejects(() => saveLocalVideoAnalysis({
    supabase: client, analysisId: 'analysis-3', coachId: 'coach-1',
    poseAnalysis: poseFromFixture(syntheticVideoFixtures.forehand)
  }), /impossible à enregistrer/);
  assert.equal(updates.length, 3);
  assert.equal(updates[2].status, 'failed');
});
