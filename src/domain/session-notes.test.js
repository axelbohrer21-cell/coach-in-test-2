import test from 'node:test';
import assert from 'node:assert/strict';
import { privateNoteChange } from './session-notes.js';

test('a status-only session update preserves existing private coach notes', () => {
  assert.deepEqual(privateNoteChange({ status: 'Annulée' }), { shouldSave: false, note: null });
});

test('an explicit private-note edit trims and saves the supplied text', () => {
  assert.deepEqual(privateNoteChange({ status: 'Prévue', coach_private_notes: '  À retravailler  ' }), {
    shouldSave: true,
    note: 'À retravailler'
  });
});

test('an explicitly empty private-note field can still clear notes intentionally', () => {
  assert.deepEqual(privateNoteChange({ coach_private_notes: '' }), { shouldSave: true, note: '' });
});
