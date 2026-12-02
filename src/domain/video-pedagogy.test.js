import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVideoLearningPlan, findVideoCurriculumMatches } from './video-pedagogy.js';

test('matches an exact tennis criterion to the Coach In curriculum and builds a session sequence', () => {
  const matches = findVideoCurriculumMatches('Coup droit', 'Prise de balle trop basse');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].match_type, 'theme_and_criterion');
  assert.equal(matches[0].needs_coach_choice, false);
  assert.equal(matches[0].coach_confirmation_required, true);
  assert.ok(matches[0].objective.intent);
  assert.ok(matches[0].objective.success);
  assert.ok(matches[0].activities.length >= 3);
  assert.ok(matches[0].activities.every(item => Number(item.minutes) > 0));
});

test('does not invent a curriculum match for an unknown criterion', () => {
  assert.deepEqual(findVideoCurriculumMatches('Coup droit', 'Angle biomécanique non référencé'), []);
});

test('can use the exact criterion when the selected theme label differs, but marks the fallback', () => {
  const matches = findVideoCurriculumMatches('CD', 'Prise de balle trop basse');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].match_type, 'criterion_only');
});

test('ambiguous exact criteria do not silently prescribe exercises', () => {
  const matches = findVideoCurriculumMatches('Service', 'Coude haut');
  assert.ok(matches.length > 1);
  assert.ok(matches.every(match => match.needs_coach_choice));
  assert.ok(matches.every(match => match.activities.length === 0));
});

test('does not turn an unreviewed observation into a correction plan', () => {
  const plan = buildVideoLearningPlan({ theme: 'Coup droit', criterion: 'Prise de balle trop basse' });
  assert.equal(plan.status, 'awaiting_coach_review');
  assert.deepEqual(plan.activities, []);
  assert.equal(plan.coach_confirmation_required, true);
});

test('creates a four-step learning loop only after coach review', () => {
  const plan = buildVideoLearningPlan({
    theme: 'Coup droit',
    criterion: 'Prise de balle trop basse',
    coachStatus: 'to_work',
    coachObservation: 'La préparation démarre après le rebond sur plusieurs répétitions.',
    duration: 60
  });
  assert.equal(plan.status, 'ready_for_coach_validation');
  assert.equal(plan.progression.length, 4);
  assert.match(plan.success_measure, /7 balles sur 10/);
  assert.match(plan.coach_observation, /préparation démarre/);
  assert.ok(plan.activities.length >= 3);
});

test('requires a coach choice when one criterion maps to multiple playing intentions', () => {
  const plan = buildVideoLearningPlan({ theme: 'Service', criterion: 'Coude haut', coachStatus: 'to_work' });
  assert.equal(plan.status, 'coach_choice_required');
  assert.deepEqual(plan.activities, []);
});

test('does not invent an exercise when the criterion is not in the catalogue', () => {
  const plan = buildVideoLearningPlan({
    theme: 'Coup droit',
    criterion: 'Angle du coude à 117 degrés',
    coachStatus: 'to_work'
  });
  assert.equal(plan.status, 'no_catalogue_match');
  assert.deepEqual(plan.activities, []);
});

test('allows the coach to resolve an ambiguous criterion by selecting a curriculum intention', () => {
  const matches = findVideoCurriculumMatches('Service', 'Coude haut');
  const selectedId = matches[0].objective.id;
  const plan = buildVideoLearningPlan({
    theme: 'Service', criterion: 'Coude haut', selectedObjectiveId: selectedId, coachStatus: 'to_work'
  });
  assert.equal(plan.status, 'ready_for_coach_validation');
  assert.equal(plan.objective.id, selectedId);
  assert.ok(plan.activities.length >= 3);
});

test('does not prescribe a correction when the coach marks the criterion not observable', () => {
  const plan = buildVideoLearningPlan({
    theme: 'Coup droit', criterion: 'Prise de balle trop basse', coachStatus: 'not_observable'
  });
  assert.equal(plan.status, 'not_observable');
  assert.deepEqual(plan.activities, []);
});
