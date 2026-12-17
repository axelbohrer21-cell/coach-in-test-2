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
