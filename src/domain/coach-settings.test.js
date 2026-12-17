import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCoachTimeZone } from './coach-settings.js';

test('normalizes a valid coach timezone', () => {
  assert.equal(normalizeCoachTimeZone(' Europe/Paris '), 'Europe/Paris');
});

test('rejects an empty coach timezone', () => {
  assert.throws(() => normalizeCoachTimeZone(''), /Choisis un fuseau horaire/);
});

test('rejects an unknown coach timezone', () => {
  assert.throws(() => normalizeCoachTimeZone('Mars/Olympus'), /n’est pas reconnu/);
});

import { formatCoachDate } from './coach-settings.js';

test('formats coach calendar dates in the selected timezone', () => {
  assert.equal(
    formatCoachDate('2026-12-17', 'UTC', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    '17/12/2026'
  );
});
