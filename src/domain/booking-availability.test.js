import test from 'node:test';
import assert from 'node:assert/strict';
import { getAvailableBookingOptions } from './booking-availability.js';

const coachId = 'coach-a';
const availability = [{
  coach_id: coachId, weekday: 1, start_time: '08:00:00',
  end_time: '12:00:00', court_number: null, active: true
}];

test('planning : convertit correctement lundi JavaScript en lundi ISO', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability
  });
  assert.deepEqual(result.courts, [1, 2, 3, 4]);
  assert.deepEqual(result.durationsByCourt[1], [60, 90, 120]);
});

test('durées : respecte la fin de disponibilité du coach', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '11:00',
    weeklyAvailability: [{ ...availability[0], end_time: '12:30:00' }]
  });
  assert.deepEqual(result.durationsByCourt[1], [60, 90]);
});

test('occupation : bloque uniquement le terrain concerné lorsqu’il est identifié', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '11:00:00', end_time: '12:00:00',
      court_number: 1, status: 'scheduled'
    }]
  });
  assert.deepEqual(result.durationsByCourt[1], [60]);
  assert.deepEqual(result.durationsByCourt[2], [60, 90, 120]);
});

test('occupation : un terrain non attribué bloque prudemment les quatre terrains', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '10:30:00', end_time: '12:00:00',
      court_number: null, court_count: 1, status: 'scheduled'
    }]
  });
  assert.deepEqual(result.courts, []);
  assert.deepEqual(result.durationsByCourt, {});
});

test('indisponibilité : tient compte de l’heure Europe/Paris sur toute la durée', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    unavailability: [{
      coach_id: coachId,
      starts_at: '2026-12-07T10:30:00+01:00',
      ends_at: '2026-12-07T11:30:00+01:00'
    }]
  });
  assert.deepEqual(result.durationsByCourt[1], []);
  assert.deepEqual(result.courts, []);
});


test('délai : exige 30 minutes exactement, en heure Europe/Paris', () => {
  const now = new Date('2026-12-07T08:12:00+01:00');
  const base = { coachId, date: '2026-12-07', weeklyAvailability: availability, now };
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '08:41' }).courts, []);
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '08:42' }).courts, [1, 2, 3, 4]);
});

test('créneau : refuse une date invalide ou un départ hors demi-heure', () => {
  assert.deepEqual(getAvailableBookingOptions({
    coachId, date: '2026-02-31', time: '10:00', weeklyAvailability: availability
  }).courts, []);
  assert.deepEqual(getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:15', weeklyAvailability: availability
  }).courts, []);
});
