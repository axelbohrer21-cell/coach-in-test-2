import test from 'node:test';
import assert from 'node:assert/strict';
import { getVideoIndicators, normalizeVideoIndicators } from './video-indicators.js';

test('returns gesture-specific indicator lists', () => {
  assert.ok(getVideoIndicators('serve').includes('Hauteur du coude'));
  assert.ok(getVideoIndicators('forehand').includes('Rotation des épaules'));
  assert.notDeepEqual(getVideoIndicators('serve'), getVideoIndicators('forehand'));
});

test('normalizes, de-duplicates and caps coach-selected indicators', () => {
  assert.deepEqual(normalizeVideoIndicators([' Coude ', 'Coude', '', 'Équilibre']), ['Coude', 'Équilibre']);
  assert.equal(normalizeVideoIndicators(Array.from({ length: 25 }, (_, i) => 'Critère ' + i)).length, 20);
});
