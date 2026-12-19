import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCoachTimeZone, formatCoachDate, normalizeCoachProfileName, normalizeCoachProfileDetails, normalizeCoachAppPreferences } from './coach-settings.js';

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

test('normalizes editable planning, collective counters, session defaults and colors', () => {
  const value = normalizeCoachAppPreferences({
    planning_start: '07:30', planning_end: '21:30',
    season_start: '2026-09-14', season_end: '2027-06-20',
    slot_activation: 'manual', block_display: 'compact',
    counter_start: '2026-09-14', counter_end: '2027-06-20',
    children_goal: '32', adult_goal: '28',
    counter_include_dates: '2026-11-11\n2026-12-24\ninvalid',
    counter_exclude_dates: ['2026-12-25'],
    default_session_profile: 'adult', default_session_level: 'competition',
    session_balance: 'tactical', session_duration: '90',
    equipment: ['plots', 'balles', 'unknown'],
    favorite_themes: 'Construction\nAttaque',
    color_pending: '#123456'
  });
  assert.equal(value.planning_start, '07:30');
  assert.equal(value.slot_activation, 'manual');
  assert.equal(value.children_goal, 32);
  assert.deepEqual(value.counter_include_dates, ['2026-11-11','2026-12-24']);
  assert.deepEqual(value.counter_exclude_dates, ['2026-12-25']);
  assert.equal(value.session_duration, '90');
  assert.deepEqual(value.equipment, ['plots','balles']);
  assert.deepEqual(value.favorite_themes, ['Construction','Attaque']);
  assert.equal(value.color_pending, '#123456');
  assert.equal(value.color_confirmed, '#2f9e72');
});
test('falls back to safe defaults for invalid coach preferences', () => {
  const value = normalizeCoachAppPreferences({home_page:'admin',planning_start:'25:90',children_goal:-1,color_pending:'red'});
  assert.equal(value.home_page, 'dashboard');
  assert.equal(value.planning_start, '08:00');
  assert.equal(value.children_goal, 30);
  assert.equal(value.color_pending, '#e5a23b');
});


test('la configuration du type de planning coach est conservée et validée', () => {
  assert.equal(normalizeCoachAppPreferences({coach_schedule_type:'coach_b'}).coach_schedule_type, 'coach_b');
  assert.equal(normalizeCoachAppPreferences({coach_schedule_type:'unknown'}).coach_schedule_type, null);
});
