import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoachScheduleType } from './coach-schedule.js';
import { buildSeriesOccurrences } from './group-series.js';

test('le type de planning vient de la configuration du compte authentifié', () => {
  const user={id:'auth-user-1'};
  const profile={id:'auth-user-1',role:'coach'};
  assert.equal(getCoachScheduleType(profile,user,{coach_schedule_type:'coach_b'}),'coach_b');
  assert.equal(getCoachScheduleType(profile,user,{coach_schedule_type:'coach_a'}),'coach_a');
});

test('un joueur, une identité incohérente ou une configuration absente ne sont pas devinés', () => {
  assert.equal(getCoachScheduleType({id:'auth-user-1',role:'player'},{id:'auth-user-1'},{coach_schedule_type:'coach_a'}),null);
  assert.equal(getCoachScheduleType({id:'profile-1',role:'coach'},{id:'auth-user-1'},{coach_schedule_type:'coach_b'}),null);
  assert.equal(getCoachScheduleType({id:'auth-user-1',role:'coach'},{id:'auth-user-1'},null),null);
});

test('les règles Coach B permettent les jours spécifiques du planning Margaux', () => {
  const tuesday=buildSeriesOccurrences({id:'b-tue-kids',coach_id:'auth-user-1',title:'Enfants mardi',audience:'enfants',weekday:2,start_time:'17:30',end_time:'19:00',court_count:1,target_sessions:30,season_start:'2026-12-08',season_end:'2026-12-15'},{coachType:'coach_b'});
  const saturday=buildSeriesOccurrences({id:'b-sat-adults',coach_id:'auth-user-1',title:'Adultes samedi',audience:'adultes',weekday:6,start_time:'09:30',end_time:'11:00',court_count:1,target_sessions:28,season_start:'2027-05-08',season_end:'2027-05-08'},{coachType:'coach_b'});
  assert.deepEqual(tuesday.map(row=>row.session_date),['2026-12-08','2026-12-15']);
  assert.deepEqual(saturday.map(row=>row.session_date),['2027-05-08']);
});
