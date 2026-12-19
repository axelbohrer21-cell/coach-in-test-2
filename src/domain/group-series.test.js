import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSeriesCounters, buildSeriesOccurrences, buildDailyGroupCourseSummary, aggregateGroupSessions, aggregateCourtCount, normalizeGroupCourseTitle, hasGroupCourtCapacity } from './group-series.js';
import { COACH_A_COUNTER_SLOTS, COACH_B_COUNTER_SLOTS } from './group-calendar.js';

const series = { id:'s1', coach_id:'c1', title:'Adultes lundi', audience:'adultes', weekday:1, start_time:'18:00', end_time:'19:30', court_count:2, target_sessions:28 };
test('compteurs Coach B : chaque créneau du même jour et du même public garde son propre décompte',()=>{
 const slots=COACH_B_COUNTER_SLOTS.filter(row=>row.weekday===1);
 const rows=[
  {coach_id:'coach-b',audience:'adultes',session_date:'2026-09-14',start_time:'18:00',end_time:'19:30',status:'completed'},
  {coach_id:'coach-b',audience:'adultes',session_date:'2026-09-14',start_time:'19:30',end_time:'21:00',status:'cancelled'},
  {coach_id:'coach-a',audience:'adultes',session_date:'2026-09-14',start_time:'18:00',end_time:'19:30',status:'completed'}
 ];
 const days=buildDailyGroupCourseSummary({groupSessions:rows,now:'2026-09-15',coachId:'coach-b',counterSlots:slots,coachType:'coach_b'});
 const monday=days.find(day=>day.weekday===1);
 assert.equal(monday.courses.length,2);
 const first=monday.courses.find(row=>row.start==='18:00');
 const second=monday.courses.find(row=>row.start==='19:30');
 assert.equal(first.completed,1);
 assert.equal(first.cancelled,0);
 assert.equal(second.completed,0);
 assert.equal(second.cancelled,1);
 assert.ok(monday.courses.every(row=>row.series_ids.length===0));
});

test('séries Coach B : mardi enfants et samedi adultes peuvent générer leurs dates',()=>{
 const tuesday=buildSeriesOccurrences({
  id:'b-tue-kids',coach_id:'coach-b',title:'Enfants mardi',audience:'enfants',weekday:2,
  start_time:'17:30',end_time:'19:00',court_count:3,target_sessions:30,
  season_start:'2026-12-08',season_end:'2026-12-15'
 },{coachType:'coach_b'});
 assert.deepEqual(tuesday.map(row=>row.session_date),['2026-12-08','2026-12-15']);
 const saturday=buildSeriesOccurrences({
  id:'b-sat-adults',coach_id:'coach-b',title:'Adultes samedi',audience:'adultes',weekday:6,
  start_time:'09:30',end_time:'11:00',court_count:3,target_sessions:28,
  season_start:'2027-05-08',season_end:'2027-05-08'
 },{coachType:'coach_b'});
 assert.deepEqual(saturday.map(row=>row.session_date),['2027-05-08']);
});

test('un compteur est indépendant par créneau et exclut les annulations', () => {
 const rows=[{series_id:'s1',status:'scheduled',session_date:'2027-01-10'},{series_id:'s1',status:'cancelled',session_date:'2026-09-21'},{series_id:'other',status:'completed',session_date:'2026-09-14'}];
 const row=buildSeriesCounters([series],rows,'2026-09-22')[0];
 assert.equal(row.completed,1); assert.equal(row.planned,1); assert.equal(row.cancelled,1); assert.equal(row.toSchedule,26);
});
test('génération annuelle respecte les vacances et la cible',()=>{
 const rows=buildSeriesOccurrences(series);
 assert.equal(rows.length,30); assert.ok(rows.every(x=>x.series_id==='s1'&&x.start_time==='18:00'&&x.court_number===null&&x.court_count===2));
});
test('un nombre de terrains hors limites est refusé',()=>{
 assert.throws(()=>buildSeriesOccurrences({...series,court_count:5}),/nombre de terrains/);
});
test('un créneau sans horaires exacts ne génère rien et est refusé',()=>{
 assert.throws(()=>buildSeriesOccurrences({...series,start_time:''}),/Horaires/);
});

test('quatre terrains utilisés sont acceptés sans attribution de court',()=>{
 const rows=buildSeriesOccurrences({...series,court_count:4});
 assert.ok(rows.length>0); assert.equal(rows[0].court_number,null); assert.equal(rows[0].court_count,4);
});

test('le mercredi adulte est accepté et un jour incompatible enfant est refusé',()=>{
 const wednesday=buildSeriesOccurrences({...series,title:'Adultes mercredi',weekday:3,start_time:'18:00',end_time:'19:30'});
 assert.ok(wednesday.length>0);
 assert.ok(wednesday.every(row=>row.audience==='adultes'&&row.start_time==='18:00'));
 assert.throws(()=>buildSeriesOccurrences({...series,audience:'enfants',weekday:1}),/Jour incompatible/);
});

test('un public inconnu est refusé',()=>{
 assert.throws(()=>buildSeriesOccurrences({...series,audience:'ados'}),/Public/);
});

test('la génération de série inclut toutes les dates de cours, y compris celles de pluie à confirmer',()=>{
 const rows=buildSeriesOccurrences(series);
 assert.equal(rows.some(row=>row.session_date==='2026-11-09'),true);
 assert.equal(rows.filter(row=>row.session_date==='2026-11-02').length,1);
});


test('compteur de série : les séances passées sont acquises automatiquement sauf annulation',()=>{
 const row=buildSeriesCounters([series],[],'2026-11-19',[{audience:'adultes',weekday:1,session_date:'2026-11-02'}])[0];
 assert.equal(row.completed,7);
 assert.equal(row.cancelled,1);
 assert.equal(row.pastUnrecorded,0);
});

test('série enfants du samedi : ajoute le premier samedi de chaque vacances Zone B',()=>{
 const childSeries={...series,id:'kids-sat',title:'Enfants samedi',audience:'enfants',weekday:6,start_time:'09:30',end_time:'14:30',target_sessions:30};
 const rows=buildSeriesOccurrences(childSeries);
 assert.ok(rows.some(row=>row.session_date==='2026-10-17'));
 assert.ok(rows.some(row=>row.session_date==='2026-12-19'));
 assert.ok(rows.some(row=>row.session_date==='2027-02-20'));
 assert.ok(rows.some(row=>row.session_date==='2027-04-17'));
 assert.equal(rows.some(row=>row.session_date==='2026-10-24'),false);
});

test('compteur enfants samedi : les samedis ajoutés aux vacances sont comptés et la pluie est déduite',()=>{
 const childSeries={...series,id:'kids-sat',title:'Enfants samedi',audience:'enfants',weekday:6,start_time:'09:30',end_time:'14:30',target_sessions:30};
 const row=buildSeriesCounters([childSeries],[],'2026-10-18',[{audience:'enfants',weekday:6,session_date:'2026-10-17'}])[0];
 assert.equal(row.eligibleDates.includes('2026-10-17'),true);
 assert.equal(row.completed,4);
 assert.equal(row.cancelled,1);
});


test('agrège les lignes par terrain en un seul cours et conserve le nombre de terrains',()=>{
 const rows=[1,2,3].map(n=>({id:'g'+n,coach_id:'c1',session_date:'2026-09-14',start_time:'17:00',end_time:'21:00',audience:'adultes',title:'Cours collectifs adultes · Lundi · Terrain '+n,status:'scheduled',court_count:1}));
 const grouped=aggregateGroupSessions(rows);
 assert.equal(grouped.length,1);
 assert.equal(grouped[0].title,'Cours collectifs adultes · Lundi');
 assert.equal(grouped[0].court_count,3);
 assert.equal(aggregateCourtCount([{court_count:3},{court_count:3}]),3);
});

test('compteurs journaliers : les cours sont toujours classés par heure de début',()=>{
 const slots=[
  {weekday:1,audience:'adultes',start:'18:00',end:'19:30',target:28},
  {weekday:1,audience:'adultes',start:'12:00',end:'13:30',target:28},
  {weekday:1,audience:'enfants',start:'09:30',end:'11:00',target:30}
 ];
 const configured=buildDailyGroupCourseSummary({counterSlots:slots,groupSessions:[],groupSeries:[],now:'2026-09-20',coachId:'c1'});
 assert.deepEqual(configured.find(day=>day.weekday===1).courses.map(row=>row.start_time),['09:30','12:00','18:00']);
 const definitions=[
  {...series,id:'late',coach_id:'c1',weekday:1,start_time:'18:00',end_time:'19:30'},
  {...series,id:'early',coach_id:'c1',weekday:1,start_time:'12:00',end_time:'13:30'}
 ];
 const derived=buildDailyGroupCourseSummary({groupSessions:[],groupSeries:definitions,now:'2026-09-20',coachId:'c1'});
 assert.deepEqual(derived.find(day=>day.weekday===1).courses.map(row=>row.start_time),['12:00','18:00']);
});

test('compteur journalier : les trois terrains ne créent pas trois cours',()=>{
 const rows=[1,2,3].map(n=>({id:'g'+n,series_id:'s'+n,coach_id:'c1',session_date:'2026-09-14',start_time:'17:00',end_time:'21:00',audience:'adultes',title:'Cours collectifs adultes · Lundi · Terrain '+n,status:'scheduled',court_count:1}));
 const definitions=[1,2,3].map(n=>({id:'s'+n,coach_id:'c1',title:'Cours collectifs adultes · Lundi · Terrain '+n,audience:'adultes',weekday:1,start_time:'17:00',end_time:'21:00',court_count:1,target_sessions:28}));
 const monday=buildDailyGroupCourseSummary({groupSessions:rows,groupSeries:definitions,now:'2026-10-01',coachId:'c1'})[0];
 assert.equal(monday.weekday,1);
 assert.equal(monday.courseCount,1);
 assert.equal(monday.target,28);
 assert.equal(monday.completed,3);
 assert.equal(monday.remaining,25);
 assert.equal(monday.courses[0].court_count,3);
 assert.equal(monday.courses[0].series_ids.length,3);
});

test('compteur journalier : conserve les créneaux distincts d’un même jour',()=>{
 const rows=[
  {coach_id:'c2',session_date:'2026-09-15',start_time:'12:15',end_time:'13:45',audience:'adultes',title:'Adultes midi',status:'scheduled',court_count:null},
  {coach_id:'c2',session_date:'2026-09-15',start_time:'17:30',end_time:'19:00',audience:'adultes',title:'Adultes soir',status:'scheduled',court_count:2}
 ];
 const tuesday=buildDailyGroupCourseSummary({groupSessions:rows,now:'2026-09-16',coachId:'c2'})[0];
 assert.equal(tuesday.courseCount,2);
 assert.deepEqual(tuesday.courses.map(row=>row.start_time),['12:15','17:30']);
 assert.equal(tuesday.courses[0].court_count,null);
 assert.equal(tuesday.courses[1].court_count,2);
});

test('normalise uniquement les suffixes de numérotation des terrains',()=>{
 assert.equal(normalizeGroupCourseTitle('Cours adultes · Terrain 2'),'Cours adultes');
 assert.equal(normalizeGroupCourseTitle('Cours adultes mardi 19 h'),'Cours adultes mardi 19 h');
});


test('les séries annuelles alimentent les compteurs même sans occurrences générées',()=>{
 const definitions=[
  {...series,id:'s1',coach_id:'c1',title:'Adultes lundi · Terrain 1',court_count:1},
  {...series,id:'s2',coach_id:'c1',title:'Adultes lundi · Terrain 2',court_count:1}
 ];
 const days=buildDailyGroupCourseSummary({groupSessions:[],groupSeries:definitions,now:'2026-12-02',coachId:'c1'});
 const monday=days.find(day=>day.weekday===1);
 assert.ok(monday);
 assert.equal(monday.courseCount,1);
 assert.equal(monday.courses[0].court_count,2);
 assert.equal(monday.courses[0].title,'Adultes lundi');
 assert.equal(monday.courses[0].target,28);
});

test('la normalisation retire le suffixe Terrain N sans modifier les noms de créneau',()=>{
 assert.equal(normalizeGroupCourseTitle('Cours collectifs adultes · Lundi · Terrain 3'),'Cours collectifs adultes · Lundi');
 assert.equal(normalizeGroupCourseTitle('Cours collectifs adultes · Mardi 19 h'),'Cours collectifs adultes · Mardi 19 h');
});


test('une annulation enregistrée ne peut pas être remplacée par une occurrence de série générée',()=>{
 const definition={...series,id:'cancelled-series',coach_id:'c1',weekday:1,audience:'adultes',court_count:2,target_sessions:28};
 const rows=[{id:'cancelled-row',series_id:'cancelled-series',coach_id:'c1',session_date:'2026-09-14',start_time:'18:00',end_time:'19:30',audience:'adultes',title:'Adultes lundi',status:'cancelled',court_count:2}];
 const monday=buildDailyGroupCourseSummary({groupSessions:rows,groupSeries:[definition],now:'2026-09-15',coachId:'c1'}).find(day=>day.weekday===1);
 assert.ok(monday);
 assert.equal(monday.completed,0);
 assert.equal(monday.cancelled,1);
 assert.equal(monday.remaining,28);
});


test('les compteurs Coach A affichent exactement les 18 créneaux enfants et adultes sans modifier les séries',()=>{
 assert.equal(COACH_A_COUNTER_SLOTS.length,18);
 assert.equal(COACH_A_COUNTER_SLOTS.filter(row=>row.audience==='enfants').length,8);
 assert.equal(COACH_A_COUNTER_SLOTS.filter(row=>row.audience==='adultes').length,10);
 const days=buildDailyGroupCourseSummary({counterSlots:COACH_A_COUNTER_SLOTS,groupSessions:[],groupSeries:[],now:'2026-09-22',coachId:'coach-a'});
 assert.deepEqual(days.map(day=>[day.weekday,day.courseCount]),[[1,3],[2,2],[3,7],[4,1],[5,2],[6,3]]);
 assert.equal(days.reduce((sum,day)=>sum+day.courseCount,0),18);
 const friday=days.find(day=>day.weekday===5).courses;
 assert.equal(friday.length,2);
 assert.ok(friday.every(row=>row.audience==='adultes'&&row.target===28));
 assert.equal(friday[0].start,'17:30');
 assert.equal(friday[0].end,'18:30');
 assert.equal(friday[1].start,'18:30');
 assert.equal(friday[1].end,'20:00');
 assert.ok(friday.every(row=>row.eligibleDates.length>0));
 assert.ok(days.flatMap(day=>day.courses).every(row=>row.counterOnly===true));
});

test('les compteurs Coach A partagent le suivi par jour et public, sans importer les annulations du Coach B',()=>{
 const rows=[
  {coach_id:'coach-a',audience:'adultes',session_date:'2026-09-14',start_time:'17:00',end_time:'21:00',status:'scheduled'},
  {coach_id:'coach-a',audience:'adultes',session_date:'2026-09-21',start_time:'17:00',end_time:'21:00',status:'cancelled'},
  {coach_id:'coach-b',audience:'enfants',session_date:'2026-09-16',start_time:'09:30',end_time:'18:00',status:'cancelled'}
 ];
 const days=buildDailyGroupCourseSummary({
  counterSlots:COACH_A_COUNTER_SLOTS,
  groupSessions:rows,
  groupSeries:[],
  manualCancellations:[{audience:'enfants',weekday:5,session_date:'2026-09-18'}],
  now:'2026-09-22',
  coachId:'coach-a'
 });
 const monday=days.find(day=>day.weekday===1);
 const mondayAdults=monday.courses.filter(row=>row.audience==='adultes');
 assert.equal(mondayAdults.length,3);
 assert.ok(mondayAdults.every(row=>row.completed===1&&row.cancelled===1&&row.target===28));
 const wednesday=days.find(day=>day.weekday===3);
 assert.ok(wednesday.courses.filter(row=>row.audience==='enfants').every(row=>row.completed===1&&row.cancelled===0));
 const fridayAdults=days.find(day=>day.weekday===5).courses;
 assert.equal(fridayAdults.length,2);
 assert.ok(fridayAdults.every(row=>row.audience==='adultes'&&row.completed===1&&row.cancelled===0));
});

test('séries Coach A : les créneaux découpés restent générables avec les règles collectives existantes',()=>{
 const monday=buildSeriesOccurrences({...series,id:'a-mon-adultes',audience:'adultes',weekday:1,start_time:'17:00',end_time:'18:30',target_sessions:28},{coachType:'coach_a'});
 const wednesday=buildSeriesOccurrences({...series,id:'a-wed-kids',audience:'enfants',weekday:3,start_time:'14:00',end_time:'15:00',target_sessions:30},{coachType:'coach_a'});
 assert.ok(monday.some(row=>row.session_date==='2026-09-14'));
 assert.ok(wednesday.some(row=>row.session_date==='2026-09-16'));
 assert.ok(monday.every(row=>row.start_time==='17:00'&&row.end_time==='18:30'));
});

test('compteurs Coach A : les séries futures sont associées au créneau exact et les terrains sont regroupés',()=>{
 const slots=COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===1&&row.audience==='adultes');
 const definitions=[
  {...series,id:'a-mon-17-1',coach_id:'coach-a',weekday:1,start_time:'17:00',end_time:'18:30',court_count:1},
  {...series,id:'a-mon-17-2',coach_id:'coach-a',weekday:1,start_time:'17:00',end_time:'18:30',court_count:1},
  {...series,id:'a-mon-1830-1',coach_id:'coach-a',weekday:1,start_time:'18:30',end_time:'19:30',court_count:1},
  {...series,id:'a-mon-1830-2',coach_id:'coach-a',weekday:1,start_time:'18:30',end_time:'19:30',court_count:1},
  {...series,id:'a-mon-1930-1',coach_id:'coach-a',weekday:1,start_time:'19:30',end_time:'21:00',court_count:1},
  {...series,id:'a-mon-1930-2',coach_id:'coach-a',weekday:1,start_time:'19:30',end_time:'21:00',court_count:1}
 ];
 const days=buildDailyGroupCourseSummary({counterSlots:slots,groupSessions:[],groupSeries:definitions,now:'2026-12-01',coachId:'coach-a',coachType:'coach_a'});
 const monday=days.find(day=>day.weekday===1);
 assert.equal(monday.courses.length,3);
 assert.deepEqual(monday.courses.map(row=>row.court_count),[2,2,2]);
 assert.deepEqual(monday.courses.map(row=>row.series_ids.length),[2,2,2]);
});


test('les séries inactives ne gonflent pas le nombre de terrains des compteurs',()=>{
 const definitions=[
  {...series,id:'wed-11-active-1',coach_id:'coach-a',weekday:3,audience:'enfants',start_time:'11:00',end_time:'12:30',court_count:1,active:true},
  {...series,id:'wed-11-active-2',coach_id:'coach-a',weekday:3,audience:'enfants',start_time:'11:00',end_time:'12:30',court_count:1,active:true},
  {...series,id:'wed-11-inactive',coach_id:'coach-a',weekday:3,audience:'enfants',start_time:'11:00',end_time:'12:30',court_count:1,active:false},
  {...series,id:'wed-14-active',coach_id:'coach-a',weekday:3,audience:'enfants',start_time:'14:00',end_time:'15:00',court_count:1,active:true},
  {...series,id:'wed-14-inactive-1',coach_id:'coach-a',weekday:3,audience:'enfants',start_time:'14:00',end_time:'15:00',court_count:1,active:false},
  {...series,id:'wed-14-inactive-2',coach_id:'coach-a',weekday:3,audience:'enfants',start_time:'14:00',end_time:'15:00',court_count:1,active:false},
  {...series,id:'sat-0930-active',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'09:30',end_time:'11:00',court_count:1,active:true},
  {...series,id:'sat-0930-inactive-1',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'09:30',end_time:'11:00',court_count:1,active:false},
  {...series,id:'sat-0930-inactive-2',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'09:30',end_time:'11:00',court_count:1,active:false},
  {...series,id:'sat-11-active-1',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'11:00',end_time:'12:30',court_count:1,active:true},
  {...series,id:'sat-11-active-2',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'11:00',end_time:'12:30',court_count:1,active:true},
  {...series,id:'sat-11-inactive',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'11:00',end_time:'12:30',court_count:1,active:false},
  {...series,id:'sat-13-active-1',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'13:00',end_time:'14:30',court_count:1,active:true},
  {...series,id:'sat-13-active-2',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'13:00',end_time:'14:30',court_count:1,active:true},
  {...series,id:'sat-13-inactive',coach_id:'coach-a',weekday:6,audience:'enfants',start_time:'13:00',end_time:'14:30',court_count:1,active:false}
 ];
 const slots=COACH_A_COUNTER_SLOTS.filter(row=>
  (row.weekday===3&&(row.start==='11:00'||row.start==='14:00')) ||
  (row.weekday===6&&['09:30','11:00','13:00'].includes(row.start))
 );
 const days=buildDailyGroupCourseSummary({
  counterSlots:slots,groupSessions:[],groupSeries:definitions,
  now:'2026-12-01',coachId:'coach-a',coachType:'coach_a'
 });
 const wednesday=days.find(day=>day.weekday===3).courses;
 const saturday=days.find(day=>day.weekday===6).courses;
 assert.deepEqual(wednesday.map(row=>[row.start,row.court_count]),[['11:00',2],['14:00',1]]);
 assert.deepEqual(saturday.map(row=>[row.start,row.court_count]),[['09:30',1],['11:00',2],['13:00',2]]);
});


test('les séries inactives sont exclues des compteurs et des occurrences futures',()=>{
 const inactive={...series,id:'inactive-series',active:false};
 const active={...series,id:'active-series',active:true};
 const counters=buildSeriesCounters([inactive,active],[],'2026-12-05');
 assert.deepEqual(counters.map(row=>row.id),['active-series']);
 assert.deepEqual(buildSeriesOccurrences(inactive,{coachType:'coach_a'}),[]);
});


test('une nouvelle saison sans série ni séance affiche un planning collectif réellement vierge', () => {
 const days=buildDailyGroupCourseSummary({groupSessions:[],groupSeries:[],now:'2027-09-13',counterSlots:null});
 assert.deepEqual(days,[]);
});


test('compteurs Coach B : les créneaux mardi enfants et samedi adultes démarrent au début de saison',()=>{
 const tuesday=COACH_B_COUNTER_SLOTS.find(row=>row.key==='b-mar-enf-1730');
 const saturday=COACH_B_COUNTER_SLOTS.find(row=>row.key==='b-sam-adu-0930');
 assert.ok(tuesday);
 assert.ok(saturday);
 assert.equal(tuesday.season_start,undefined);
 assert.equal(saturday.season_start,undefined);
 const days=buildDailyGroupCourseSummary({
  counterSlots:[tuesday,saturday],groupSessions:[],groupSeries:[],
  now:'2026-09-20',coachId:'coach-b',coachType:'coach_b'
 });
 const tuesdayCourse=days.find(day=>day.weekday===2)?.courses.find(row=>row.start==='17:30');
 const saturdayCourse=days.find(day=>day.weekday===6)?.courses.find(row=>row.start==='09:30');
 assert.ok(tuesdayCourse.eligibleDates.includes('2026-09-15'));
 assert.ok(saturdayCourse.eligibleDates.includes('2026-09-19'));
 assert.equal(tuesdayCourse.completed,1);
 assert.equal(saturdayCourse.completed,1);
});

test('paramètres coach : période, objectif et exceptions pilotent son compteur sans toucher aux autres coaches', () => {
 const slots=COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===1&&row.audience==='adultes').slice(0,1);
 const days=buildDailyGroupCourseSummary({
  groupSessions:[],groupSeries:[],coachId:'coach-a',counterSlots:slots,coachType:'coach_a',now:'2027-01-01',
  counterPreferences:{
   counter_start:'2026-09-14',counter_end:'2026-10-12',
   adult_goal:7,children_goal:31,
   counter_include_dates:['2026-10-05'],counter_exclude_dates:['2026-09-21']
  }
 });
 const row=days.find(day=>day.weekday===1).courses[0];
 assert.equal(row.target,7);
 assert.deepEqual(row.eligibleDates,['2026-09-14','2026-09-28','2026-10-05','2026-10-12']);
 assert.equal(row.completed,4);
});


test('une série archivée conserve son historique sans régénérer les cours futurs', () => {
 const archived={...series,id:'archived',active:false,season_start:'2026-09-14',season_end:'2026-09-28'};
 const sessions=[{series_id:'archived',status:'cancelled',session_date:'2026-09-28'}];
 const counter=buildSeriesCounters([archived],sessions,'2026-09-22',[],null,true)[0];
 assert.equal(counter.completed,2);
 assert.equal(counter.planned,0);
 assert.equal(buildSeriesOccurrences(archived).length,0);
 const days=buildDailyGroupCourseSummary({groupSessions:sessions,groupSeries:[archived],now:'2026-09-22',coachId:'c1',includeArchived:true});
 const monday=days.find(day=>day.weekday===1);
 assert.ok(monday);
 assert.equal(monday.courses.length,1);
 assert.equal(monday.courses[0].completed,2);
 assert.equal(monday.courses[0].toSchedule,0);
});


test('un nouveau créneau personnalisé apparaît en plus des compteurs historiques du coach',()=>{
 const custom={...series,id:'custom-monday',coach_id:'c1',weekday:1,start_time:'12:30',end_time:'14:00',season_start:'2026-09-14',season_end:'2026-09-28'};
 const slots=COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===1&&row.audience==='adultes');
 const days=buildDailyGroupCourseSummary({groupSessions:[],groupSeries:[custom],now:'2026-09-22',coachId:'c1',counterSlots:slots,coachType:'coach_a'});
 const monday=days.find(day=>day.weekday===1);
 assert.ok(monday.courses.some(row=>row.start==='12:30'&&row.end==='14:00'));
 assert.equal(monday.courses.length,slots.length+1);
});


test('capacité collective : exige des terrains libres sur chaque demi-heure',()=>{
 const occurrence={session_date:'2027-01-04',start_time:'17:00',end_time:'18:30'};
 const capacity=[
  {session_date:'2027-01-04',slot_start:'17:00:00',available_courts:4,capacity_known:true},
  {session_date:'2027-01-04',slot_start:'17:30:00',available_courts:4,capacity_known:true},
  {session_date:'2027-01-04',slot_start:'18:00:00',available_courts:2,capacity_known:true}
 ];
 assert.equal(hasGroupCourtCapacity(occurrence,capacity,1),true);
 assert.equal(hasGroupCourtCapacity(occurrence,capacity,2),true);
 assert.equal(hasGroupCourtCapacity(occurrence,capacity,3),false);
 assert.equal(hasGroupCourtCapacity(occurrence,capacity.slice(0,2),1),false);
 assert.equal(hasGroupCourtCapacity({...occurrence,session_date:'2027-01-11'},capacity,1),false);
});

test('la RPC SQL refuse les occurrences incohérentes avec leur série',()=>{
 const migration=readFileSync(new URL('../../supabase/migrations/20261219171257_validate_group_series_occurrences.sql',import.meta.url),'utf8');
 assert.match(migration,/x\.session_date < \(p_series->>'season_start'\)::date/);
 assert.match(migration,/extract\(isodow from x\.session_date\)::integer/);
 assert.match(migration,/x\.start_time is distinct from \(p_series->>'start_time'\)::time/);
 assert.match(migration,/x\.audience is distinct from p_series->>'audience'/);
 assert.match(migration,/having count\(\*\) > 1/);
 assert.match(migration,/v_expected_count > 100/);
});

test('la modification d’une série et de ses séances futures passe par une RPC atomique propriétaire',()=>{
 const migration=readFileSync(new URL('../../supabase/migrations/20261219172042_atomic_group_series_update.sql',import.meta.url),'utf8');
 assert.match(migration,/security invoker/i);
 assert.match(migration,/for update/i);
 assert.match(migration,/update public\.group_course_series/i);
 assert.match(migration,/update public\.group_sessions/i);
 assert.match(migration,/session_date >= \(now\(\) at time zone 'Europe\/Paris'\)::date/);
 assert.match(migration,/Le public et le jour d’une série existante sont verrouillés/);
 const service=readFileSync(new URL('../services/data.js',import.meta.url),'utf8');
 assert.match(service,/rpc\('update_group_course_series_with_sessions'/);
});
