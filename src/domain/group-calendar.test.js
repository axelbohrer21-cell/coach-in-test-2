import test from 'node:test';
import assert from 'node:assert/strict';
import { CANCELLED_GROUP_DATES, generateTeachingDates, isTeachingDate, isWithinTeachingWindow, isPrivateLessonDateAllowed, isPublicHoliday, isSchoolHoliday, buildDaySeriesOverview, buildHolidayStageOccurrences, isHolidayStageCourtBlocked, GROUP_SEASON, getWeekProgram, COACH_A_COUNTER_SLOTS, COACH_B_GROUP_BLOCKS, COACH_B_COUNTER_SLOTS, ZONE_B_HOLIDAYS_2027_2028, SPECIAL_VACATION_SATURDAYS } from './group-calendar.js';


test('planning Coach B : 14 créneaux exacts verrouillés', () => {
  assert.equal(COACH_B_GROUP_BLOCKS.length,14);
  assert.equal(COACH_B_COUNTER_SLOTS.length,14);
  assert.deepEqual(COACH_B_GROUP_BLOCKS.find(row=>row.key==='b-mar-enf-1730'), {
    key:'b-mar-enf-1730', audience:'enfants', weekday:2, start:'17:30', end:'19:00'
  });
  assert.equal(isTeachingDate('2026-09-15','enfants',{coachType:'coach_b'}),true);
  assert.equal(isTeachingDate('2026-09-15','enfants'),false);
  assert.equal(isWithinTeachingWindow('2026-09-15','17:30','19:00','enfants','coach_b'),true);
  assert.equal(isWithinTeachingWindow('2026-09-15','17:30','18:30','enfants','coach_b'),false);
  assert.equal(isWithinTeachingWindow('2026-09-16','12:30','13:30','enfants','coach_b'),false);
  assert.equal(isWithinTeachingWindow('2026-09-14','12:30','14:00','adultes','coach_a'),true);
  assert.equal(isTeachingDate('2027-05-08','adultes',{coachType:'coach_b'}),true);
  assert.deepEqual(generateTeachingDates({
    start:'2026-12-08',end:'2026-12-15',audience:'enfants',weekday:2,coachType:'coach_b'
  }),['2026-12-08','2026-12-15']);
});

test('compteurs Coach A du lundi : cours indépendant puis plateau partagé puis cours indépendant', () => {
  const monday = COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===1);
  assert.deepEqual(monday.map(row=>[row.start,row.end,row.court_count]),[
    ['17:00','18:30',2],['18:30','19:30',2],['19:30','21:00',2]
  ]);
});

test('compteurs Coach A : terrains exacts mardi 17h30 et mercredi 9h30', () => {
  const tuesday = COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===2);
  assert.deepEqual(tuesday.map(row=>[row.start,row.end,row.court_count]),[
    ['17:30','19:00',1],['19:00','20:30',3]
  ]);
  const wednesdayChildren = COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===3&&row.audience==='enfants');
  assert.deepEqual(wednesdayChildren.map(row=>[row.start,row.end,row.court_count]),[
    ['09:30','11:00',2],['11:00','12:30',2],['14:00','15:00',1],['15:00','16:30',3],['16:30','18:00',3]
  ]);
});

test('compteurs Coach A corrigés mercredi, vendredi et samedi', () => {
  const pick = (weekday) => COACH_A_COUNTER_SLOTS.filter(row=>row.weekday===weekday).map(row=>[row.start,row.end,row.court_count]);
  assert.deepEqual(pick(3).filter(row=>row[0]==='11:00'||row[0]==='14:00'),[
    ['11:00','12:30',2],['14:00','15:00',1]
  ]);
  assert.deepEqual(pick(5),[['17:30','18:30',2],['18:30','20:00',2]]);
  assert.deepEqual(pick(6),[
    ['09:30','11:00',1],['11:00','12:30',2],['13:00','14:30',2]
  ]);
});

test('jours fériés 2027 : lundi de Pâques corrigé au 29 mars, le 5 avril reste ouvré et le 8 mai reste autorisé', () => {
  assert.equal(isPublicHoliday('2027-03-29'), true);
  assert.equal(isPrivateLessonDateAllowed('2027-03-29'), false);
  assert.equal(isPrivateLessonDateAllowed('2027-02-22',{allowSchoolHolidays:true}), true);
  assert.equal(isPrivateLessonDateAllowed('2027-02-22'), false);
  assert.equal(isPublicHoliday('2027-04-05'), false);
  assert.equal(isPrivateLessonDateAllowed('2027-04-05'), true);
  assert.equal(isPrivateLessonDateAllowed('2027-05-06'), false); // Ascension
  assert.equal(isPrivateLessonDateAllowed('2027-05-08'), true); // Exception validée
  assert.equal(isPrivateLessonDateAllowed('2029-05-08',{publicHolidays:['2029-05-08']}), true); // Exception annuelle
  assert.equal(isPrivateLessonDateAllowed('2030-05-08',{publicHolidays:['2030-05-08']}), true); // Exception annuelle
  assert.equal(isPrivateLessonDateAllowed('2022-05-08',{publicHolidays:['2022-05-08']}), false); // Le dimanche reste bloqué
});

test('stages vacances : bloquent uniquement les terrains 1 à 3 pendant 9 h 30–16 h 30', () => {
  assert.equal(isHolidayStageCourtBlocked('2026-10-19','09:00',60,1),true);
  assert.equal(isHolidayStageCourtBlocked('2026-10-19','16:00',60,3),true);
  assert.equal(isHolidayStageCourtBlocked('2026-10-19','16:30',60,1),false);
  assert.equal(isHolidayStageCourtBlocked('2026-10-19','10:00',60,4),false);
  assert.equal(isHolidayStageCourtBlocked('2026-10-24','10:00',60,1),false);
  assert.equal(isHolidayStageCourtBlocked('2026-11-03','10:00',60,1),false);
});

test('cours enfants : mercredi et samedi, hors vacances Zone B', () => {
  const wednesdays = generateTeachingDates({ audience:'enfants', weekday:3 });
  const saturdays = generateTeachingDates({ audience:'enfants', weekday:6 });
  assert.equal(wednesdays.length,32);
  assert.equal(saturdays.length,32);
  assert.equal(wednesdays.includes('2026-11-11'),true); // jour férié autorisé aux enfants
  assert.equal(saturdays.includes('2027-05-08'),true);
  assert.equal(saturdays.includes('2027-04-17'),true); // premier samedi des vacances de printemps
  assert.equal(saturdays.includes('2027-04-24'),false); // autres samedis des vacances exclus
  assert.equal(saturdays.includes('2026-10-17'),true); // premier samedi de la Toussaint
  assert.equal(saturdays.includes('2026-10-24'),false); // autres samedis des vacances exclus
});

test('cours adultes : lundi à vendredi selon le planning confirmé', () => {
  assert.equal(generateTeachingDates({ audience:'adultes', weekday:1 }).length,30);
  assert.equal(generateTeachingDates({ audience:'adultes', weekday:2 }).length,32);
  assert.equal(generateTeachingDates({ audience:'adultes', weekday:3 }).length,31);
  assert.equal(generateTeachingDates({ audience:'adultes', weekday:4 }).length,31);
  assert.equal(generateTeachingDates({ audience:'adultes', weekday:5 }).length,32);
  assert.equal(isTeachingDate('2027-05-06','adultes'),false); // Ascension
  assert.equal(isTeachingDate('2026-11-02','adultes'),true); // date affichée, pluie cochable manuellement
  assert.equal(isTeachingDate('2027-01-04','adultes'),true); // reprise après Noël
  assert.deepEqual(GROUP_SEASON.weeklySchedule.find(row=>row.key==='adultes-mercredi'), { key:'adultes-mercredi', audience:'adultes', weekday:3, start:'18:00', end:'21:00', courts:[1,2,3] });
  assert.deepEqual(GROUP_SEASON.weeklySchedule.find(row=>row.key==='enfants-mercredi').courts,[1,2,3]);
  assert.deepEqual(GROUP_SEASON.weeklySchedule.find(row=>row.key==='enfants-samedi').courts,[1,2,3]);
});

test('compteurs : les dates passées sont réalisées par défaut et les annulations sont exclues', () => {
  const rows = [
    { audience:'adultes', session_date:'2026-09-14', status:'completed' },
    { audience:'adultes', session_date:'2026-09-21', status:'scheduled' },
    { audience:'adultes', session_date:'2026-09-28', status:'cancelled' }
  ];
  const monday = buildDaySeriesOverview({ groupSessions:rows, now:'2026-09-22' })[0];
  assert.equal(monday.completed,2);
  assert.equal(monday.planned,0);
  assert.equal(monday.remaining,26);
  assert.equal(monday.pastUnrecorded,0);
});

test('compteurs à jour au 19 novembre : dates écoulées comptées par défaut, vacances exclues', () => {
  const rows = buildDaySeriesOverview({ now:'2026-11-19' });
  const counts = Object.fromEntries(rows.map(row=>[row.key,row.completed]));
  assert.deepEqual(counts,{
    'adultes-lundi':8,'adultes-mardi':8,'adultes-mercredi':7,'adultes-jeudi':7,'adultes-vendredi':7,
    'enfants-mercredi':8,'enfants-samedi':7
  });
});

test('toutes les dates ouvrées restent visibles et les jours de pluie sont cochables', () => {
  const mondays = generateTeachingDates({ audience:'adultes', weekday:1 });
  const thursdays = generateTeachingDates({ audience:'adultes', weekday:4 });
  assert.deepEqual(Object.keys(CANCELLED_GROUP_DATES), []);
  assert.equal(isTeachingDate('2026-11-02','adultes'), true);
  assert.equal(isTeachingDate('2026-11-09','adultes'), true);
  assert.equal(isTeachingDate('2026-11-12','adultes'), true);
  assert.equal(mondays.includes('2026-11-02'), true);
  assert.equal(mondays.includes('2026-11-09'), true);
  assert.equal(thursdays.includes('2026-11-12'), true);
});

test('les compteurs retirent uniquement les jours cochés manuellement comme pluie', () => {
  const overview = buildDaySeriesOverview({ now:'2026-11-17', manualCancellations:[{audience:'adultes',weekday:1,session_date:'2026-11-02'},{audience:'adultes',weekday:4,session_date:'2026-11-12'}] });
  const monday = overview.find(row => row.key === 'adultes-lundi');
  const thursday = overview.find(row => row.key === 'adultes-jeudi');
  assert.equal(monday.eligibleDates.includes('2026-11-02'), true);
  assert.equal(monday.eligibleDates.includes('2026-11-09'), true);
  assert.equal(thursday.eligibleDates.includes('2026-11-12'), true);
  assert.equal(monday.expectedByNow, monday.completed);
  assert.equal(thursday.expectedByNow, thursday.completed);
});


test('compteurs multi-coachs : chaque créneau est distinct, les doubles créneaux du mardi ne fusionnent pas', () => {
  const rows = [
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-14', start_time:'18:00', end_time:'21:00', status:'completed' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-15', start_time:'12:15', end_time:'13:45', status:'completed' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-15', start_time:'17:30', end_time:'20:30', status:'completed' },
    { coach_id:'coach-b', audience:'enfants', session_date:'2026-09-16', start_time:'09:30', end_time:'18:00', status:'completed' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-16', start_time:'18:00', end_time:'19:30', status:'completed' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-17', start_time:'18:00', end_time:'19:30', status:'completed' },
    { coach_id:'coach-b', audience:'enfants', session_date:'2026-09-19', start_time:'09:30', end_time:'13:30', status:'completed' },
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-09-14', start_time:'17:00', end_time:'21:00', status:'completed' }
  ];
  const overview = buildDaySeriesOverview({ groupSessions:rows, coachId:'coach-b', now:'2026-09-22' });
  assert.equal(overview.length,7);
  assert.equal(overview.filter(row=>row.weekday===2&&row.audience==='adultes').length,2);
  assert.equal(overview.some(row=>row.start_time==='12:15'&&row.end_time==='13:45'),true);
  assert.equal(overview.some(row=>row.start_time==='17:30'&&row.end_time==='20:30'),true);
  assert.equal(overview.some(row=>row.weekday===5),false);
  assert.ok(overview.every(row=>!row.key.includes('coach-a')));
});

test('compteurs multi-terrains : une série avec trois terrains compte une seule séance par date', () => {
  const rows = [1,2,3].map(court_number => ({
    coach_id:'coach-a', audience:'adultes', session_date:'2026-09-14',
    start_time:'17:00', end_time:'21:00', court_number, status:'completed'
  }));
  const overview = buildDaySeriesOverview({ groupSessions:rows, coachId:'coach-a', now:'2026-09-15' });
  assert.equal(overview.length,1);
  assert.equal(overview[0].completed,1);
});

test('annulation multi-terrains : un cours reste compté si un terrain est maintenu', () => {
  const rows = [
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-09-14', start_time:'17:00', end_time:'21:00', court_number:1, status:'cancelled' },
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-09-14', start_time:'17:00', end_time:'21:00', court_number:2, status:'completed' },
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-09-21', start_time:'17:00', end_time:'21:00', court_number:1, status:'cancelled' },
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-09-21', start_time:'17:00', end_time:'21:00', court_number:2, status:'cancelled' }
  ];
  const row = buildDaySeriesOverview({ groupSessions:rows, coachId:'coach-a', now:'2026-09-22' })[0];
  assert.equal(row.cancelled,1);
  assert.equal(row.completed,1);
});

test('les stages de vacances ne créent pas de séries collectives hebdomadaires', () => {
  const rows = [
    { coach_id:'coach-a', audience:'enfants', session_date:'2026-10-19', start_time:'09:30', end_time:'16:30', title:'Stage enfants · Vacances de Toussaint', status:'scheduled' },
    { coach_id:'coach-a', audience:'enfants', session_date:'2026-10-21', start_time:'09:30', end_time:'18:00', title:'Cours enfants', status:'scheduled' },
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-10-19', start_time:'17:00', end_time:'21:00', title:'Cours adultes', status:'scheduled' }
  ];
  const overview = buildDaySeriesOverview({ groupSessions:rows, coachId:'coach-a', now:'2026-10-22' });
  assert.equal(overview.length,2);
  assert.equal(overview.some(row=>row.start_time==='09:30'&&row.end_time==='16:30'),false);
  assert.equal(overview.some(row=>row.audience==='enfants'&&row.weekday===3&&row.start_time==='09:30'&&row.end_time==='18:00'),true);
});

test('compteur individuel : annulations et cours planifiés sont dédoublonnés par date', () => {
  const rows = [
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-14', start_time:'18:00', end_time:'21:00', court_number:1, status:'cancelled' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-14', start_time:'18:00', end_time:'21:00', court_number:2, status:'cancelled' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-28', start_time:'18:00', end_time:'21:00', court_number:1, status:'scheduled' },
    { coach_id:'coach-b', audience:'adultes', session_date:'2026-09-28', start_time:'18:00', end_time:'21:00', court_number:2, status:'scheduled' },
    { coach_id:'coach-a', audience:'adultes', session_date:'2026-09-14', start_time:'17:00', end_time:'21:00', status:'completed' }
  ];
  const row = buildDaySeriesOverview({ groupSessions:rows, coachId:'coach-b', now:'2026-09-22' })[0];
  assert.equal(row.cancelled,1);
  assert.equal(row.planned,1);
  assert.equal(row.completed,1);
});

test('stages vacances : du lundi au vendredi, 9 h 30–16 h 30 sur les terrains 1, 2 et 3', () => {
  const stages = buildHolidayStageOccurrences({ startDate:'2026-10-19', endDate:'2026-10-24' });
  assert.equal(stages.length,5);
  assert.deepEqual(stages.map(row=>row.session_date),[
    '2026-10-19','2026-10-20','2026-10-21','2026-10-22','2026-10-23'
  ]);
  for (const row of stages) {
    assert.equal(row.start_time,'09:30');
    assert.equal(row.end_time,'16:30');
    assert.deepEqual(row.courts,[1,2,3]);
    assert.equal(row.audience,'enfants');
  }
});

test('stages vacances : aucune occurrence le week-end ni hors vacances', () => {
  assert.equal(buildHolidayStageOccurrences({startDate:'2026-10-24',endDate:'2026-10-25'}).length,0);
  assert.equal(buildHolidayStageOccurrences({startDate:'2026-11-03',endDate:'2026-11-06'}).length,0);
});


test('programme pédagogique : les semaines de vacances sont sautées après les semaines MATCH', () => {
  const program = { weeks:Array.from({length:30},(_,index)=>({week:index+1,theme:index===4?'MATCH':`Semaine ${index+1}`,courts:[]})) };
  const weeks = getWeekProgram(program);
  assert.equal(weeks[4].startDate,'2026-10-12');
  assert.equal(weeks[5].startDate,'2026-11-02');
  assert.equal(weeks[11].startDate,'2026-12-14');
  assert.equal(weeks[12].startDate,'2027-01-04');
  assert.equal(weeks[18].startDate,'2027-02-15');
  assert.equal(weeks[19].startDate,'2027-03-08');
  assert.equal(weeks[24].startDate,'2027-04-12');
  assert.equal(weeks[25].startDate,'2027-05-03');
  assert.equal(weeks[29].startDate,'2027-05-31');
});


test('calendrier Zone B : lundi de Pâques 2027 et jours de reprise', () => {
  assert.equal(isPrivateLessonDateAllowed('2027-03-29'), false);
  assert.equal(isPrivateLessonDateAllowed('2027-04-05'), true);
  assert.equal(isPrivateLessonDateAllowed('2027-05-08'), true);
  assert.equal(isSchoolHoliday('2027-01-03'), true);
  assert.equal(isSchoolHoliday('2027-01-04'), false);
  assert.equal(isSchoolHoliday('2027-03-07'), true);
  assert.equal(isSchoolHoliday('2027-03-08'), false);
  assert.equal(isSchoolHoliday('2027-05-02'), true);
  assert.equal(isSchoolHoliday('2027-05-03'), false);
  assert.equal(isTeachingDate('2027-03-29','adultes'), false);
  assert.equal(isTeachingDate('2027-04-05','adultes'), true);
});



test('compteurs Coach B : nombre de terrains conforme au planning de Margaux', () => {
  const pick = (weekday) => COACH_B_COUNTER_SLOTS.filter(row=>row.weekday===weekday).map(row=>[row.start,row.end,row.court_count]);
  assert.deepEqual(pick(2),[['12:15','13:45',2],['17:30','19:00',2],['19:00','20:30',3]]);
  assert.deepEqual(pick(3),[['09:30','11:00',1],['11:00','12:30',1],['13:30','15:00',1],['15:00','16:30',1],['16:30','18:00',1],['18:00','19:30',3]]);
  assert.deepEqual(pick(4),[['18:00','19:30',1]]);
  assert.deepEqual(pick(6),[['09:30','11:00',2],['11:00','12:00',1]]);
  assert.equal(COACH_A_COUNTER_SLOTS.some(row=>row.weekday===2&&row.start==='09:30'),false);
  assert.equal(COACH_A_COUNTER_SLOTS.find(row=>row.weekday===3&&row.start==='09:30')?.court_count,2);
});


test('la saison 2027-2028 applique les vacances officielles Zone B et les samedis de stage',()=>{
 assert.equal(isSchoolHoliday('2027-10-25'),true);
 assert.equal(isSchoolHoliday('2027-11-08'),false);
 assert.equal(isSchoolHoliday('2028-02-12'),true);
 assert.equal(isSchoolHoliday('2028-04-08'),true);
 assert.ok(SPECIAL_VACATION_SATURDAYS.includes('2027-10-23'));
 assert.ok(SPECIAL_VACATION_SATURDAYS.includes('2028-04-08'));
 const saturdays=generateTeachingDates({start:'2027-09-13',end:'2028-06-18',audience:'enfants',weekday:6});
 assert.ok(saturdays.includes('2027-10-23'));
 assert.equal(saturdays.includes('2027-10-30'),false);
 assert.ok(saturdays.includes('2028-04-08'));
 assert.equal(saturdays.includes('2028-04-15'),false);
});

test('le 8 mai reste autorisé chaque année malgré son statut de jour férié',()=>{
 assert.equal(isPublicHoliday('2028-05-08'),true);
 assert.equal(isPrivateLessonDateAllowed('2028-05-08'),true);
 assert.equal(isTeachingDate('2028-05-08','adultes'),true);
 assert.equal(isPrivateLessonDateAllowed('2028-05-25'),false);
 assert.equal(isPrivateLessonDateAllowed('2028-02-12'),false);
 assert.equal(isPrivateLessonDateAllowed('2028-04-15'),false);
});


test('Coach A reste configurable dans l’amplitude du club et Coach B conserve ses créneaux verrouillés', () => {
  // Coach A peut configurer librement un créneau dans l’amplitude 08 h–22 h.
  assert.equal(isWithinTeachingWindow('2026-09-14','12:30','14:00','adultes'), true);
  // Coach B doit respecter ses créneaux collectifs exacts, même côté domaine.
  assert.equal(isWithinTeachingWindow('2026-09-14','18:00','19:30','adultes','coach_b'), true);
  assert.equal(isWithinTeachingWindow('2026-09-15','17:30','19:00','enfants','coach_b'), true);
  assert.equal(isWithinTeachingWindow('2026-09-14','12:30','14:00','adultes','coach_b'), false);
  assert.equal(isWithinTeachingWindow('2026-09-15','08:00','09:00','enfants','coach_b'), false);
  assert.equal(isWithinTeachingWindow('2026-09-14','07:30','09:00','adultes'), false);
  assert.equal(isWithinTeachingWindow('2026-09-14','21:30','22:30','adultes'), false);
  assert.equal(isWithinTeachingWindow('2026-09-14','14:00','12:30','adultes'), false);
});
