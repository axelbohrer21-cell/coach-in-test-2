import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePlayerProgress,buildCoachIntelligence,buildAdaptiveTrainingProgram} from './intelligence.js';
const player={id:'p1',first_name:'Lucas',last_name:'Martin'};
const evaluations=[
{id:'e3',player_id:'p1',evaluated_at:'2026-11-10T12:00:00Z',technical_score:15,tactical_score:12},
{id:'e2',player_id:'p1',evaluated_at:'2026-11-03T12:00:00Z',technical_score:14,tactical_score:11},
{id:'e1',player_id:'p1',evaluated_at:'2026-10-27T12:00:00Z',technical_score:13,tactical_score:10},
{id:'e0',player_id:'p1',evaluated_at:'2026-10-20T12:00:00Z',technical_score:10,tactical_score:10}
];
test('confirme un axe répété sur deux journées parmi trois',()=>{
 const criteria=['e3','e2'].map(evaluation_id=>({evaluation_id,player_id:'p1',criterion_id:'c1',criterion:'Revers en défense',criterion_type:'improvement'}));
 const result=analyzePlayerProgress({player,evaluations,evaluationCriteria:criteria,now:Date.parse('2026-11-17T12:00:00Z')});
 assert.equal(result.priority.criterion,'Revers en défense');assert.equal(result.criteriaConfidence,'recurrent');
 assert.equal(result.observationDayCount,4);assert.equal(result.trends.find(row=>row.label==='Technique').delta,null);
});
test('ne compte pas trois bilans saisis le même jour comme trois observations',()=>{
 const sameDay=evaluations.slice(0,3).map((row,index)=>({...row,evaluated_at:'2026-11-20T12:0'+index+':00Z'}));
 const criteria=sameDay.map(row=>({evaluation_id:row.id,criterion_id:'c1',criterion:'Revers',criterion_type:'improvement'}));
 const result=analyzePlayerProgress({player,evaluations:sameDay,evaluationCriteria:criteria});
 assert.equal(result.reportCount,3);assert.equal(result.observationDayCount,1);assert.equal(result.priority,null);assert.equal(result.criteriaConfidence,'insufficient');
});
test('ne compare pas les tendances sans trois journées notées dans chaque période',()=>{
 const result=analyzePlayerProgress({player,evaluations:evaluations.slice(0,2)});
 assert.equal(result.trends.find(row=>row.label==='Technique').delta,null);
});
test('isole les joueurs archivés et agrège les priorités par joueur',()=>{
 const result=buildCoachIntelligence({players:[player,{id:'p2',archived_at:'2026-01-01'}],evaluations,evaluationCriteria:['e3','e2'].map(evaluation_id=>({evaluation_id,criterion_id:'c1',criterion:'Revers en défense',criterion_type:'improvement'}))});
 assert.equal(result.insights.length,1);assert.equal(result.playersWithPriority,1);assert.equal(result.recurringThemes[0].playerCount,1);
});
test('détecte une progression seulement avec un historique complet et construit un cycle',()=>{
 const six=[
 {id:'n3',player_id:'p1',evaluated_at:'2026-11-17',technical_score:12,tactical_score:15},
 {id:'n2',player_id:'p1',evaluated_at:'2026-11-10',technical_score:12,tactical_score:14},
 {id:'n1',player_id:'p1',evaluated_at:'2026-11-03',technical_score:12,tactical_score:13},
 {id:'o3',player_id:'p1',evaluated_at:'2026-10-27',technical_score:12,tactical_score:10},
 {id:'o2',player_id:'p1',evaluated_at:'2026-10-20',technical_score:12,tactical_score:10},
 {id:'o1',player_id:'p1',evaluated_at:'2026-10-13',technical_score:12,tactical_score:10}
 ];
 const result=analyzePlayerProgress({player,evaluations:six});
 assert.ok(result.stagnation.includes('Technique'));assert.equal(result.fastestProgress.label,'Tactique');assert.equal(result.fourWeekPlan.length,4);
 const program=buildAdaptiveTrainingProgram({player,evaluations:six});
 assert.equal(program.ready,true);assert.equal(program.sessions.length,10);assert.ok(program.sessions.every(step=>step.objective&&step.coachAction&&step.success));
});
test('refuse un cycle si les bilans sont concentrés sur moins de trois journées',()=>{
 const same=evaluations.slice(0,3).map(row=>({...row,evaluated_at:'2026-11-20T15:00:00Z'}));
 const result=buildAdaptiveTrainingProgram({player,evaluations:same});
 assert.equal(result.ready,false);assert.equal(result.sessions.length,0);
});


test('isole strictement les bilans, séances, vidéos et défis du coach connecté',()=>{
 const scopedEvaluations=evaluations.map((row,index)=>({...row,created_by:index<2?'coach-a':'coach-b'}));
 const criteria=[
  {evaluation_id:'e3',criterion_id:'c1',criterion:'Revers en défense',criterion_type:'improvement'},
  {evaluation_id:'e2',criterion_id:'c1',criterion:'Revers en défense',criterion_type:'improvement'},
  {evaluation_id:'e1',criterion_id:'c1',criterion:'Revers en défense',criterion_type:'improvement'}
 ];
 const result=buildCoachIntelligence({
  players:[player],coachId:'coach-a',evaluations:scopedEvaluations,evaluationCriteria:criteria,
  sessions:[{id:'s-a',player_id:'p1',created_by:'coach-a',session_date:'2026-11-10'},{id:'s-b',player_id:'p1',created_by:'coach-b',session_date:'2026-11-11'}],
  videoAnalyses:[{id:'v-a',player_id:'p1',coach_id:'coach-a'},{id:'v-b',player_id:'p1',coach_id:'coach-b'}],
  challenges:[{id:'c-a',player_id:'p1',coach_id:'coach-a',status:'active'},{id:'c-b',player_id:'p1',coach_id:'coach-b',status:'active'}]
 });
 assert.equal(result.insights[0].reportCount,2);
 assert.equal(result.insights[0].observationDayCount,2);
 assert.equal(result.insights[0].priority,null);
 assert.equal(result.insights[0].sessionCount,1);
 assert.equal(result.insights[0].videoCount,1);
 assert.equal(result.insights[0].activeChallenge.id,'c-a');
});


test('le cycle personnalisé ne mélange pas les observations de deux coachs',()=>{
 const mixed=[
  ...evaluations.slice(0,3).map(row=>({...row,created_by:'coach-a'})),
  {id:'b3',player_id:'p1',created_by:'coach-b',evaluated_at:'2026-11-17',technical_score:2},
  {id:'b2',player_id:'p1',created_by:'coach-b',evaluated_at:'2026-11-16',technical_score:2},
  {id:'b1',player_id:'p1',created_by:'coach-b',evaluated_at:'2026-11-15',technical_score:2}
 ];
 const coachCriteria=['e3','e2'].map(evaluation_id=>({evaluation_id,player_id:'p1',criterion_id:'rev',criterion:'Revers en défense',criterion_type:'improvement'}));
  const result=buildAdaptiveTrainingProgram({
  player,evaluations:mixed,evaluationCriteria:coachCriteria,coachId:'coach-a',
  sessions:[{id:'sa',player_id:'p1',created_by:'coach-a',session_date:'2026-11-12'},{id:'sb',player_id:'p1',created_by:'coach-b',session_date:'2026-11-13'}],
  challenges:[{id:'ca',player_id:'p1',coach_id:'coach-a',status:'active',objective:'Défi Axel'},{id:'cb',player_id:'p1',coach_id:'coach-b',status:'active',objective:'Défi Margaux'}]
 });
 assert.equal(result.analysis.reportCount,3);
 assert.equal(result.completedSessionCount,1);
 assert.equal(result.activeChallenge.id,'ca');
});


test('le cycle attribue des exercices distincts aux étapes lorsqu’une bibliothèque suffisante existe',()=>{
 const six=[
  {id:'n3',player_id:'p1',evaluated_at:'2026-11-17',technical_score:12},
  {id:'n2',player_id:'p1',evaluated_at:'2026-11-10',technical_score:12},
  {id:'n1',player_id:'p1',evaluated_at:'2026-11-03',technical_score:12},
  {id:'o3',player_id:'p1',evaluated_at:'2026-10-27',technical_score:12},
  {id:'o2',player_id:'p1',evaluated_at:'2026-10-20',technical_score:12},
  {id:'o1',player_id:'p1',evaluated_at:'2026-10-13',technical_score:12}
 ];
 const criteria=['n3','n2'].map(evaluation_id=>({evaluation_id,criterion_id:'rev',criterion:'Régularité revers',main_theme:'Technique',subtheme:'Revers',criterion_type:'improvement'}));
 const library=[
  ['a','Observation et mesure de la régularité revers','Établir une référence'],
  ['b','Séries de régularité revers','Répétition et contrôle'],
  ['c','Variation de trajectoire du revers','Varier les effets et la hauteur'],
  ['d','Choix tactique revers en points','Lire et décider face à l’adversaire'],
  ['e','Enchaînement revers et frappe suivante','Replacement et combinaison'],
  ['f','Points à thème revers','Transfert match et opposition'],
  ['g','Bilan de régularité revers','Mesurer les acquis']
 ].map(([id,title,objective])=>({id,category:'particulier',title,theme:'Technique',subtheme:'Revers',objective}));
 const program=buildAdaptiveTrainingProgram({player,evaluations:six,evaluationCriteria:criteria,library});
 assert.equal(program.ready,true);
 assert.equal(program.sessions.length,10);
 const ids=program.sessions.map(row=>row.exercise?.id).filter(Boolean);
 assert.equal(ids.length,7);
 assert.equal(new Set(ids).size,ids.length);
 assert.ok(program.sessions.filter(row=>!row.exercise).every(row=>row.exerciseRecommendation.includes('situation originale')));
});
