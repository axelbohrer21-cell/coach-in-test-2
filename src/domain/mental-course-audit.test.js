// CI verification copy of the isolated Coach In reference branch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const mentalSource = await readFile(new URL('../views/mental-coaching.js', import.meta.url), 'utf8');
const stylesSource = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');

function extractJson(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, 'Missing source marker: ' + startMarker);
  const contentStart = start + startMarker.length;
  const end = source.indexOf(endMarker, contentStart);
  assert.notEqual(end, -1, 'Missing end marker: ' + endMarker);
  return JSON.parse(source.slice(contentStart, end));
}

const questionBank = extractJson(
  mentalSource,
  'const mentalQuestionBank = ',
  ';\nconst mentalLessonPhases'
);
const drillCoaching = extractJson(
  mentalSource,
  'const mentalDrillCoaching = ',
  ';\nmentalModules.forEach(course => course.drills.forEach'
);

const answerMapMatch = mentalSource.match(/const mentalCorrectAnswerIndexes = \{([\s\S]*?)\n\};/);
assert.ok(answerMapMatch, 'The correct-answer map must exist');
const correctAnswerIndexes = Object.fromEntries(
  [...answerMapMatch[1].matchAll(/(\w+):\[([0-2],[0-2],[0-2])\]/g)]
    .map(([, id, indexes]) => [id, indexes.split(',').map(Number)])
);

const expectedAnswerIndexes = {
  focus: [1, 1, 1],
  confidence: [1, 2, 0],
  emotions: [1, 1, 1],
  routines: [0, 1, 0],
  pressure: [1, 1, 0],
  imagery: [1, 1, 1],
  mistakes: [1, 0, 1],
  tactics: [0, 1, 0],
  motivation: [1, 1, 1],
  breathing: [1, 1, 0],
  competition: [0, 1, 1],
  coach: [1, 1, 0]
};

const moduleColors = [...mentalSource.matchAll(
  /\{id:'([^']+)',title:'[^']+',tag:'[^']+',color:'([^']+)'/g
)].map(([, id, color]) => ({ id, color }));

const drillNames = [...mentalSource.matchAll(
  /\['([^']+)',\s*'([0-9]+)\s*min'/g
)].map(([, name]) => name);

test('12 mental courses each have three questions, three options and three explanations', () => {
  assert.equal(moduleColors.length, 12);
  assert.deepEqual(Object.keys(questionBank).sort(), moduleColors.map(({ id }) => id).sort());
  for (const [courseId, questions] of Object.entries(questionBank)) {
    assert.equal(questions.length, 3, courseId + ' must have exactly three questions');
    for (const [index, question] of questions.entries()) {
      assert.equal(question[1].length, 3, courseId + ' question ' + (index + 1) + ' must have three options');
      assert.equal(question[2].length, 3, courseId + ' question ' + (index + 1) + ' must have three explanations');
      assert.equal(new Set(question[1]).size, 3, courseId + ' question ' + (index + 1) + ' options must be distinct');
    }
  }
});

test('the marked correct answer is the pedagogically correct option for all 36 questions', () => {
  assert.deepEqual(correctAnswerIndexes, expectedAnswerIndexes);
  for (const [courseId, questions] of Object.entries(questionBank)) {
    questions.forEach((question, index) => {
      const feedback = question[2][correctAnswerIndexes[courseId][index]];
      assert.ok(feedback && feedback.length > 25, courseId + ' question ' + (index + 1) + ' needs a meaningful explanation');
    });
  }
});

test('36 tennis exercises have unique names, positive durations and a coach guide', () => {
  assert.equal(drillNames.length, 36);
  assert.equal(new Set(drillNames).size, 36);
  assert.deepEqual(Object.keys(drillCoaching).sort(), moduleColors.map(({ id }) => id).sort());
  for (const [courseId, drills] of Object.entries(drillCoaching)) {
    assert.equal(drills.length, 3, courseId + ' must have three coach guides');
    drills.forEach((guide, index) => {
      assert.equal(guide.length, 2, courseId + ' exercise ' + (index + 1) + ' needs an observation cue and a debrief question');
      assert.ok(guide.every(value => typeof value === 'string' && value.trim().length > 15));
    });
  }
});

test('every course lasts at least 60 minutes and the timeline totals its phases', () => {
  for (const { id } of moduleColors) {
    const start = mentalSource.indexOf("{id:'" + id + "',");
    const next = mentalSource.indexOf('\n  {id:', start + 1);
    const end = next === -1 ? mentalSource.indexOf('\n];', start) : next;
    const block = mentalSource.slice(start, end);
    const drillsStart = block.indexOf('drills:[');
    const drillsEnd = block.indexOf('],transfer:', drillsStart);
    assert.ok(drillsStart !== -1 && drillsEnd !== -1, id + ' must have a drill list');
    const durations = [...block.slice(drillsStart, drillsEnd).matchAll(/'([0-9]+)\s*min'/g)].map(([, value]) => Number(value));
    assert.equal(durations.length, 3);
    assert.ok(44 + durations.reduce((sum, value) => sum + value, 0) >= 60, id + ' must last at least 60 minutes');
  }
});

test('all 12 courses have distinct visual themes and the lesson UI uses those colors throughout', () => {
  assert.equal(new Set(moduleColors.map(({ color }) => color)).size, 12);
  for (const { color } of moduleColors) {
    assert.ok(stylesSource.includes('.mental-' + color + '{'), 'Missing theme style for ' + color);
  }
  for (const selector of [
    '.mental-player-course .mental-player-exercise{',
    '.mental-player-course .mental-player-reflection{',
    '.mental-player-course .mental-timeline-number{',
    '.mental-player-course .mental-player-submit button{',
    '.mental-player-course .mental-explanation-slide{'
  ]) {
    assert.ok(stylesSource.includes(selector), 'Missing course-wide theme styling: ' + selector);
  }
});

test('player question, written-answer, explanation and submission controls are wired', () => {
  for (const selector of [
    'data-mental-question-submit',
    'data-mental-text-submit',
    'data-mental-response-form',
    'data-mental-question-card',
    'data-mental-text-card',
    'data-feedback-transfer'
  ]) {
    assert.ok(mentalSource.includes(selector) || appSource.includes(selector), 'Missing interaction hook: ' + selector);
  }
  assert.ok(appSource.includes("card.dataset.answered='true'"));
  assert.ok(appSource.includes("const missing=cards.filter(card=>{"));
  assert.ok(appSource.includes("card.dataset.answered==='true'"));
  assert.ok(appSource.includes("const completed=cards.length-missing.length"));
});

test('coach-only education is excluded from the player mental journey', () => {
  assert.ok(mentalSource.includes("export const playerMentalModules = mentalModules.filter(course => course.id !== 'coach');"));
  assert.ok(mentalSource.includes("playerMentalModules.find(course=>course.id===id)"));
  assert.ok(mentalSource.includes("const totalDrills=playerMentalModules.length*3;"));
  assert.ok(mentalSource.includes("const journeyComplete=completedThemes===playerMentalModules.length;"));
  assert.ok(mentalSource.includes("mental-library mental-player-library mental-player-platform"));
  assert.ok(mentalSource.includes("const courses=group.ids.map(id=>playerMentalModules.find(course=>course.id===id)).filter(Boolean);"));
});
