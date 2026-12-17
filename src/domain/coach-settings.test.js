import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCoachTimeZone, formatCoachDate, normalizeCoachProfileName, normalizeCoachProfileDetails } from './coach-settings.js';

test('normalizes a valid coach timezone', () => {
  assert.equal(normalizeCoachTimeZone(' Europe/Paris '), 'Europe/Paris');
});

test('rejects an empty coach timezone', () => {
  assert.throws(() => normalizeCoachTimeZone(''), /Choisis un fuseau horaire/);
});

test('rejects an unknown coach timezone', () => {
  assert.throws(() => normalizeCoachTimeZone('Mars/Olympus'), /n’est pas reconnu/);
});

test('formats coach calendar dates in the selected timezone', () => {
  assert.equal(
    formatCoachDate('2026-12-17', 'UTC', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    '17/12/2026'
  );
});

test('normalizes coach profile names and rejects missing names', () => {
  assert.deepEqual(normalizeCoachProfileName({ firstName: ' Axel ', lastName: ' Bohrer ' }), {
    firstName: 'Axel',
    lastName: 'Bohrer'
  });
  assert.throws(() => normalizeCoachProfileName({ firstName: '', lastName: 'Bohrer' }), /prénom/);
});

test('normalizes optional coach contact and presentation fields', () => {
  assert.deepEqual(normalizeCoachProfileDetails({
    phone: ' 06 00 00 00 00 ',
    professionalTitle: ' Coach tennis ',
    bio: ' Présentation '
  }), {
    phone: '06 00 00 00 00',
    professionalTitle: 'Coach tennis',
    bio: 'Présentation'
  });
  assert.throws(() => normalizeCoachProfileDetails({ bio: 'x'.repeat(1001) }), /1 000/);
});
