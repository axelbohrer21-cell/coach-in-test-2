import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeVideoAnalysisReport } from '../../supabase/functions/_shared/video-analysis-preservation.js';

test('reanalysis refreshes machine output while preserving coach review on matching criteria', () => {
  const previous = {
    summary: 'old summary',
    coach_checklist_reviewed_at: '2026-12-19T10:00:00.000Z',
    local_request: { objective: 'service toss', indicators: ['contact'] },
    coach_checklist: [
      { id: 'check_1', criterion: 'Contact', status: 'validated', coach_note: 'Point de contact stable', reviewed_at: '2026-12-19T09:00:00.000Z' },
      { id: 'check_2', criterion: 'Appuis', status: 'to_work', coach_note: 'Fléchir davantage', reviewed_at: '2026-12-19T09:05:00.000Z' },
    ],
    video_annotations: [{ id: 'arrow-1', tool: 'arrow' }],
    timestamped_notes: [{ id: 'note-1', timestamp: 4.2, text: 'Bonne préparation' }],
  };
  const generated = {
    summary: 'fresh summary',
    confidence: 0.82,
    coach_checklist: [
      { id: 'indicator_1', criterion: 'Contact', status: 'to_review', prompt: 'Nouvelle observation' },
      { id: 'indicator_2', criterion: 'Replacement', status: 'to_review', prompt: 'Observer le replacement' },
    ],
  };
  const result = mergeVideoAnalysisReport(previous, generated);
  assert.equal(result.summary, 'fresh summary');
  assert.equal(result.confidence, 0.82);
  assert.deepEqual(result.coach_checklist[0], {
    id: 'indicator_1', criterion: 'Contact', status: 'validated',
    coach_note: 'Point de contact stable', reviewed_at: '2026-12-19T09:00:00.000Z',
    prompt: 'Nouvelle observation',
  });
  assert.equal(result.coach_checklist[1].criterion, 'Replacement');
  assert.equal(result.coach_checklist[2].criterion, 'Appuis');
  assert.equal(result.coach_checklist[2].status, 'to_work');
  assert.equal(result.coach_checklist_reviewed_at, previous.coach_checklist_reviewed_at);
  assert.deepEqual(result.local_request, previous.local_request);
  assert.deepEqual(result.video_annotations, previous.video_annotations);
  assert.deepEqual(result.timestamped_notes, previous.timestamped_notes);
});

test('reanalysis does not invent coach review state for an untouched checklist', () => {
  const result = mergeVideoAnalysisReport(
    { coach_checklist: [{ id: 'a', criterion: 'Service', status: 'to_review', coach_note: '' }] },
    { coach_checklist: [{ id: 'b', criterion: 'Service', status: 'to_review' }] },
  );
  assert.equal(result.coach_checklist.length, 1);
  assert.equal(result.coach_checklist[0].status, 'to_review');
  assert.equal(result.coach_checklist[0].coach_note, '');
});

test('non-object prior reports safely merge with generated reports', () => {
  assert.deepEqual(mergeVideoAnalysisReport(null, { summary: 'fresh' }), {
    summary: 'fresh', coach_checklist: [], coach_checklist_reviewed_at: null, local_request: null,
  });
});
