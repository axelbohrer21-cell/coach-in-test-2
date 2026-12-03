import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendSessionExercises, recommendProgramExercises, buildMatchTransfer, buildSessionCoachingPlan } from './session-recommendations.js';

const library = [
  { id:'a', category:'particulier', title:'Régularité revers', theme:'Technique', subtheme:'Revers', objective:'Stabiliser le revers croisé', instructions:'Tenir la diagonale' },
  { id:'b', category:'particulier', title:'Défense revers en déplacement', theme:'Défense', subtheme:'Revers', objective:'Jouer haut et long', instructions:'Se replacer après la frappe' },
  { id:'c', category:'collectif', title:'Revers collectif', theme:'Revers', instructions:'Atelier collectif' },
  { id:'d', category:'particulier', title:'Service ciblé', theme:'Service', instructions:'Zones de service' }
];
const evaluations = [{id:'e2',player_id:'p1',evaluated_at:'2026-11-10'},{id:'e1',player_id:'p1',evaluated_at:'2026-11-03'},{id:'e0',player_id:'p1',evaluated_at:'2026-10-27'}];
const evaluationCriteria = ['e2','e1','e0'].map(evaluation_id => ({evaluation_id,player_id:'p1',criterion_id:'c1',criterion:'Régularité revers',main_theme:'Technique',subtheme:'Revers',criterion_type:'improvement'}));

test('recommande deux exercices particuliers reliés au critère récurrent', () => {
  const result = recommendSessionExercises({playerId:'p1',evaluations,evaluationCriteria,library});
  assert.equal(result.priority.criterion,'Régularité revers');
  assert.equal(result.exerciseOne.id,'a');
  assert.equal(result.exerciseTwo.id,'b');
});
test('ne propose pas de contenu collectif dans un cours particulier', () => {
  const result = recommendSessionExercises({playerId:'p1',evaluations,evaluationCriteria,library});
  assert.notEqual(result.exerciseOne?.category,'collectif');
});
test('évite de répéter les deux derniers exercices lorsqu’une alternative pertinente existe', () => {
  const sessions = [{player_id:'p1',session_date:'2026-11-12',exercise_1:'Régularité revers',exercise_2:''}];
  const result = recommendSessionExercises({playerId:'p1',evaluations,evaluationCriteria,library,sessions});
  assert.equal(result.exerciseOne.id,'b');
  assert.equal(result.varietyApplied,true);
});
test('intègre un défi actif et une observation vidéo concordante sans les rendre obligatoires', () => {
  const challenges=[{player_id:'p1',status:'active',objective:'Réussir le revers en défense'}];
  const videoAnalyses=[{player_id:'p1',created_at:'2026-11-14',coach_summary:'revers défense'}];
  const result=recommendSessionExercises({playerId:'p1',evaluations,evaluationCriteria,library,challenges,videoAnalyses});
  assert.equal(result.activeChallenge.objective,challenges[0].objective);
  assert.equal(typeof result.videoSignalUsed,'boolean');
});
test('produit un objectif, une consigne, une contrainte et un indicateur mesurable', () => {
  const recommendation=recommendSessionExercises({playerId:'p1',evaluations,evaluationCriteria,library});
  const plan=buildSessionCoachingPlan(recommendation,90);
  assert.match(plan.objective,/Régularité revers/);
  assert.match(plan.success,/6 réalisations/);
  assert.ok(plan.cue && plan.constraint);
});
test('retour match reprend le critère observé', () => {
  assert.match(buildMatchTransfer({criterion:'Prise de balle tôt'}),/Prise de balle tôt/);
});

import { generateOriginalSession } from './session-generator.js';
test('crée une séance originale sans bibliothèque',()=>{const p=generateOriginalSession({theme:'service',playerName:'Alex',level:'Intermédiaire',duration:90});assert.equal(p.generation_mode,'original');assert.equal(p.theme,'Service');assert.match(p.exercise_1,/lancer/i);assert.match(p.exercise_2,/première frappe/i);assert.equal(p.phases.reduce((n,x)=>n+x.minutes,0),90);});
test('intègre priorité, défi et historique',()=>{const p=generateOriginalSession({theme:'defense',priority:{criterion:'Défense revers'},challenge:{objective:'Jouer haut et long'},recentSessions:[{theme:'Défense'}],duration:60});assert.match(p.coaching_notes,/Défense revers/);assert.match(p.coaching_notes,/Jouer haut et long/);assert.match(p.coaching_notes,/séances récentes/);assert.equal(p.phases.reduce((n,x)=>n+x.minutes,0),60);});
test('adapte la charge aux jeunes débutants',()=>{const p=generateOriginalSession({theme:'construction',age:10,level:'Débutant'});assert.equal(p.adaptation,'Progression accessible');assert.match(p.coaching_notes,/Séries de 4 à 6 balles/);});


test('répartit les exercices du cycle sans répétition et favorise la correspondance avec chaque étape',()=>{
 const priority={criterion:'Régularité revers',main_theme:'Technique',subtheme:'Revers'};
 const stages=[
  {stage:'Diagnostic'},{stage:'Stabilisation'},{stage:'Variabilite'},{stage:'Prise de décision'},
  {stage:'Enchaînement'},{stage:'Transfert match'},{stage:'Bilan'}
 ];
 const items=[
  {id:'a',category:'particulier',title:'Observation et mesure de la régularité revers',theme:'Technique',subtheme:'Revers',objective:'Établir une référence'},
  {id:'b',category:'particulier',title:'Séries de régularité revers',theme:'Technique',subtheme:'Revers',objective:'Répétition et contrôle'},
  {id:'c',category:'particulier',title:'Variation de trajectoire du revers',theme:'Technique',subtheme:'Revers',objective:'Varier les effets et la hauteur'},
  {id:'d',category:'particulier',title:'Choix tactique revers en points',theme:'Technique',subtheme:'Revers',objective:'Lire et décider face à l’adversaire'},
  {id:'e',category:'particulier',title:'Enchaînement revers et frappe suivante',theme:'Technique',subtheme:'Revers',objective:'Replacement et combinaison'},
  {id:'f',category:'particulier',title:'Points à thème revers',theme:'Technique',subtheme:'Revers',objective:'Transfert match et opposition'},
  {id:'g',category:'particulier',title:'Bilan de régularité revers',theme:'Technique',subtheme:'Revers',objective:'Mesurer les acquis'}
 ];
 const selected=recommendProgramExercises({playerId:'p1',priority,library:items,stages});
 const ids=selected.filter(Boolean).map(row=>row.id);
 assert.equal(ids.length,7);
 assert.equal(new Set(ids).size,7);
 assert.equal(selected[0].id,'a');
 assert.equal(selected[5].id,'f');
 assert.ok(selected[6]);
 const bilanSuggestion=recommendProgramExercises({playerId:'p1',priority,library:items,stages:[{stage:'Bilan'}]})[0];
 assert.equal(bilanSuggestion.id,'g');
});
test('les recommandations ignorent les observations et défis de l’autre coach',()=>{
 const rows=evaluations.map((row,index)=>({...row,created_by:index===0?'coach-a':'coach-b'}));
 const challenges=[{id:'a',player_id:'p1',coach_id:'coach-a',status:'active',objective:'Défi A'},{id:'b',player_id:'p1',coach_id:'coach-b',status:'active',objective:'Défi B'}];
 const result=recommendSessionExercises({playerId:'p1',coachId:'coach-a',evaluations:rows,evaluationCriteria,challenges,library});
 assert.equal(result.reportCount,1);
 assert.equal(result.priority,null);
 assert.equal(result.activeChallenge.id,'a');
});

test('un défi actif devient la priorité des exercices même si un autre critère est plus récurrent',()=>{
  const criteria=[...evaluationCriteria,...['e2','e1','e0'].map(evaluation_id=>({
    evaluation_id,player_id:'p1',criterion_id:'c2',criterion:'Défense revers',
    main_theme:'Technique',subtheme:'Revers',criterion_type:'improvement'
  }))];
  const challenges=[{player_id:'p1',coach_id:'coach-a',status:'active',criterion_id:'c2',criterion:'Défense revers',objective:'Jouer haut et long'}];
  const result=recommendSessionExercises({
    playerId:'p1',coachId:'coach-a',evaluations:evaluations.map(row=>({...row,created_by:'coach-a'})),
    evaluationCriteria:criteria,library,challenges
  });
  assert.equal(result.priority.criterion,'Défense revers');
  assert.equal(result.priority.source,'active_challenge');
  assert.equal(result.exerciseOne.id,'b');
  assert.match(result.reason,/défi actif/i);
});
