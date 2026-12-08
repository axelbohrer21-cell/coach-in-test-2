import test from 'node:test';
import assert from 'node:assert/strict';
import { hasEvaluationContent, validateEvaluationCriteria, newlyUnlockedAchievements, recommendChallenge, challengeEvaluationResult, radarPoints, selectRecentObservationDays, evaluateManualChallenge, aggregateDailyScores, rankChallengeCandidates } from './progression.js';

test('un bilan doit contenir au moins une note ou un critère', () => {
  assert.equal(hasEvaluationContent({}, []), false);
  assert.equal(hasEvaluationContent({ technical_score: 12 }, []), true);
  assert.equal(hasEvaluationContent({}, [{ criterion_id: 'a' }]), true);
});

test('un critère sélectionné conserve une mesure numérique valide', () => {
  assert.equal(validateEvaluationCriteria([{criterion_id:'a',criterion_type:'improvement',measured_value:'7.5'}]), true);
  assert.throws(() => validateEvaluationCriteria([{criterion_id:'a',criterion_type:'improvement',measured_value:'abc'}]), /numérique/);
});

test('une réussite est débloquée après trois évaluations distinctes du même identifiant', () => {
  const rows = ['e1','e2','e3'].map(evaluation_id => ({criterion_id:'c1',criterion_type:'positive',evaluation_id}));
  assert.deepEqual(newlyUnlockedAchievements(rows), [{criterion_id:'c1',validation_count:3}]);
});

test('un critère répété dans un même bilan ne gonfle pas sa fréquence', () => {
  const rows = [
    {criterion_id:'c1',criterion:'Régularité',criterion_type:'improvement',evaluation_id:'e1'},
    {criterion_id:'c1',criterion:'Régularité',criterion_type:'improvement',evaluation_id:'e1'},
    {criterion_id:'c1',criterion:'Régularité',criterion_type:'improvement',evaluation_id:'e2'}
  ];
  assert.deepEqual(recommendChallenge(rows), {criterion_id:'c1',criterion:'Régularité',occurrences:2});
});

test('le défi priorise une difficulté récurrente dans le secteur le plus faible à fréquence égale', () => {
  const days = [
    { date:'2026-12-03', rows:[{technical_score:8,tactical_score:14,physical_score:13,mental_score:12}] },
    { date:'2026-12-02', rows:[{technical_score:9,tactical_score:15,physical_score:14,mental_score:12}] },
    { date:'2026-12-01', rows:[{technical_score:10,tactical_score:13,physical_score:15,mental_score:13}] }
  ];
  const history = [
    {criterion_id:'t',criterion:'Choix tactique',criterion_type:'improvement',main_theme:'Tactique',evaluation_id:'a',observation_date:'2026-12-03'},
    {criterion_id:'t',criterion:'Choix tactique',criterion_type:'improvement',main_theme:'Tactique',evaluation_id:'b',observation_date:'2026-12-02'},
    {criterion_id:'x',criterion:'Placement revers',criterion_type:'improvement',main_theme:'Technique',evaluation_id:'a',observation_date:'2026-12-03'},
    {criterion_id:'x',criterion:'Placement revers',criterion_type:'improvement',main_theme:'Technique',evaluation_id:'b',observation_date:'2026-12-02'}
  ];
  const ranked = rankChallengeCandidates(history, days);
  assert.equal(ranked[0].criterion_id, 'x');
  assert.equal(ranked[0].sectorScore, 9);
  assert.equal(ranked[0].occurrences, 2);
});

test('un critère isolé ne déclenche pas automatiquement un défi', () => {
  const ranked = rankChallengeCandidates([
    {criterion_id:'x',criterion:'Service',criterion_type:'improvement',main_theme:'Technique',evaluation_id:'a',observation_date:'2026-12-03'}
  ], [{date:'2026-12-03',rows:[{technical_score:7}]}]);
  assert.deepEqual(ranked, []);
});

test('un défi compare la mesure à la cible selon son opérateur', () => {
  assert.equal(challengeEvaluationResult({measuredValue:8,targetValue:8,operator:'gte'}), true);
  assert.equal(challengeEvaluationResult({measuredValue:7,targetValue:8,operator:'gte'}), false);
  assert.equal(challengeEvaluationResult({measuredValue:7,targetValue:8,operator:'lte'}), true);
});

test('le radar conserve les quatre secteurs et leurs valeurs', () => {
  const result = radarPoints({technical_score:10,tactical_score:12,physical_score:null,mental_score:15});
  assert.equal(result.axes.length,4);
  assert.match(result.polygon, /,/);
});


test('groups multiple reports into distinct observation days', () => {
  const days = selectRecentObservationDays([
    { id: 'a', evaluated_at: '2026-12-02T09:00:00Z' },
    { id: 'b', evaluated_at: '2026-12-02T16:00:00Z' },
    { id: 'c', evaluated_at: '2026-12-01T10:00:00Z' },
    { id: 'd', evaluated_at: '2026-11-30T10:00:00Z' }
  ], 3);
  assert.deepEqual(days.map(day => day.date), ['2026-12-02', '2026-12-01', '2026-11-30']);
  assert.equal(days[0].rows.length, 2);
});

test('unlocks an achievement only across three distinct observation days', () => {
  const sameDay = [
    { criterion_id: 'serve', criterion_type: 'positive', evaluation_id: 'a', observation_date: '2026-12-02' },
    { criterion_id: 'serve', criterion_type: 'positive', evaluation_id: 'b', observation_date: '2026-12-02' },
    { criterion_id: 'serve', criterion_type: 'positive', evaluation_id: 'c', observation_date: '2026-12-02' }
  ];
  assert.deepEqual(newlyUnlockedAchievements(sameDay), []);
  const distinctDays = sameDay.map((row, index) => ({ ...row, observation_date: `2026-12-0${index + 1}` }));
  assert.equal(newlyUnlockedAchievements(distinctDays)[0].validation_count, 3);
});

test('challenge frequency counts distinct observation days, not multiple reports on one day', () => {
  const rows = [
    { criterion_id: 'serve', criterion: 'Coude haut', criterion_type: 'improvement', evaluation_id: 'a', observation_date: '2026-12-02' },
    { criterion_id: 'serve', criterion: 'Coude haut', criterion_type: 'improvement', evaluation_id: 'b', observation_date: '2026-12-02' },
    { criterion_id: 'serve', criterion: 'Coude haut', criterion_type: 'improvement', evaluation_id: 'c', observation_date: '2026-12-01' }
  ];
  assert.equal(recommendChallenge(rows).occurrences, 2);
});


test('a manual challenge ignores missing measurements instead of counting them as failures', () => {
  const challenge = { criterion_id: 'return', target_value: 8, comparison_operator: 'gte' };
  assert.equal(evaluateManualChallenge([], challenge), null);
  assert.equal(evaluateManualChallenge([
    { criterion_id: 'return', criterion_type: 'improvement', measured_value: null }
  ], challenge), null);
  assert.deepEqual(evaluateManualChallenge([
    { criterion_id: 'return', criterion_type: 'improvement', measured_value: 9 }
  ], challenge), { currentValue: 9, success: true });
  assert.deepEqual(evaluateManualChallenge([
    { criterion_id: 'return', criterion_type: 'improvement', measured_value: 6 }
  ], challenge), { currentValue: 6, success: false });
});


test('daily score chart averages multiple reports from the same day', () => {
  const daily = aggregateDailyScores([
    { evaluated_at: '2026-12-02T09:00:00Z', technical_score: 10 },
    { evaluated_at: '2026-12-02T16:00:00Z', technical_score: 14 },
    { evaluated_at: '2026-12-01T10:00:00Z', technical_score: 8 },
    { evaluated_at: '2026-12-03T10:00:00Z', technical_score: null },
    { evaluated_at: '2026-12-04T10:00:00Z', technical_score: 22 }
  ], 'technical_score');
  assert.deepEqual(daily, [
    { date: '2026-12-01', value: 8, reportCount: 1 },
    { date: '2026-12-02', value: 12, reportCount: 2 }
  ]);
});


import { resolvePlayerCard } from './player-card.js';
const playerCardReport=(date,values)=>({evaluated_at:date,technical_score:values[0],tactical_score:values[1],physical_score:values[2],mental_score:values[3]});

test('carte joueur : statistiques sur 100 et palier Or calculés depuis le dernier bilan',()=>{
  const card=resolvePlayerCard([
    playerCardReport('2026-01-01T10:00:00Z',[8,10,12,10]),
    playerCardReport('2026-02-01T10:00:00Z',[16,15,14,15])
  ], {
    automatic_overall:75,
    automatic_tier:'gold',
    automatic_stats:{tec:80,tac:75,phy:70,men:75}
  });
  assert.deepEqual(card.stats.map(x=>x.value),[80,75,70,75]);
  assert.equal(card.overall,75);
  assert.equal(card.tier.id,'gold');
  assert.equal(Math.round(card.progress),33);
});
test('carte joueur : le palier évolue automatiquement vers Platine',()=>{
  const card=resolvePlayerCard([playerCardReport('2026-02-01T10:00:00Z',[18,18,17,18])]);
  assert.equal(card.overall,89);
  assert.equal(card.tier.id,'platinum');
  assert.equal(card.progress,100);
});
test('carte joueur : les domaines non notés restent non renseignés',()=>{
  const card=resolvePlayerCard([playerCardReport('2026-02-01T10:00:00Z',[null,10,'',null])]);
  assert.deepEqual(card.stats.map(x=>x.value),[null,50,null,null]);
  assert.equal(card.overall,50);
  assert.equal(card.tier.id,'bronze');
});
test('carte joueur : les anciens réglages manuels ne bloquent plus le bilan',()=>{
  const card=resolvePlayerCard([playerCardReport('2026-02-01T10:00:00Z',[18,18,17,18])],{tier:'bronze',overall_override:20,stats_override:{tec:1}});
  assert.equal(card.overall,89);
  assert.equal(card.tier.id,'platinum');
});


test('carte joueur : moyenne les trois bilans les plus récents pour chaque statistique',()=>{
  const card=resolvePlayerCard([
    playerCardReport('2026-01-01T10:00:00Z',[4,4,4,4]),
    playerCardReport('2026-02-01T10:00:00Z',[12,12,12,12]),
    playerCardReport('2026-03-01T10:00:00Z',[18,18,18,18]),
    playerCardReport('2026-04-01T10:00:00Z',[16,16,16,16])
  ]);
  assert.equal(card.reportCount,3);
  assert.deepEqual(card.stats.map(x=>x.value),[77,77,77,77]);
  assert.equal(card.overall,77);
  assert.equal(card.tier.id,'gold');
});
test('carte joueur : moyenne les bilans disponibles sans inventer les notes manquantes',()=>{
  const card=resolvePlayerCard([
    playerCardReport('2026-01-01T10:00:00Z',[10,null,12,'']),
    playerCardReport('2026-02-01T10:00:00Z',[14,8,null,null])
  ]);
  assert.equal(card.reportCount,2);
  assert.deepEqual(card.stats.map(x=>x.value),[60,40,60,null]);
  assert.equal(card.overall,53);
  assert.equal(card.tier.id,'bronze');
});
