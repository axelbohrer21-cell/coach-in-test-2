import test from 'node:test';
import assert from 'node:assert/strict';
import { clearMentalDraft, getMentalDraftProgress, loadMentalDraft, saveMentalDraft } from '../services/mental-drafts.js';

function installStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
  return values;
}

test('mental drafts are isolated by player and course', () => {
  installStorage();
  saveMentalDraft({ userId: 'player-a', moduleId: 'focus', values: { goal: 'Revenir au point' }, answered: {} });
  assert.equal(loadMentalDraft('player-a', 'focus').values.goal, 'Revenir au point');
  assert.equal(loadMentalDraft('player-b', 'focus'), null);
  assert.equal(loadMentalDraft('player-a', 'confidence'), null);
});

test('mental draft progress counts completed learning steps', () => {
  installStorage();
  saveMentalDraft({
    userId: 'player-a',
    moduleId: 'focus',
    values: { goal: 'Objectif concret' },
    answered: { 'question:q1': true, 'drill:0': true, 'reflection:1': false }
  });
  assert.deepEqual(getMentalDraftProgress('player-a', 'focus', 8), {
    count: 2, total: 8, percent: 25, updatedAt: loadMentalDraft('player-a', 'focus').updatedAt
  });
});

test('clearing a submitted mental course removes its local draft', () => {
  installStorage();
  saveMentalDraft({ userId: 'player-a', moduleId: 'focus', values: { goal: 'Test' }, answered: {} });
  assert.equal(clearMentalDraft('player-a', 'focus'), true);
  assert.equal(loadMentalDraft('player-a', 'focus'), null);
});

test('malformed local draft data is ignored safely', () => {
  const values = installStorage();
  values.set('coach-in:mental-course-draft:v1:player-a:focus', '{bad json');
  assert.equal(loadMentalDraft('player-a', 'focus'), null);
});
