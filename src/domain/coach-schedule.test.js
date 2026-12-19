import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getCoachScheduleType } from './coach-schedule.js';
import { buildSeriesOccurrences } from './group-series.js';

const COACH_A_ID='f22eb57b-4299-46ca-a499-87a54888b1db';
const COACH_B_ID='e9aae5ee-3731-4a28-a023-85567724b674';
const TEST_COACH_A_ID='080c4568-6140-4ba0-8252-8fcdb023a64d';
const TEST_COACH_B_ID='5360a637-eed3-4201-87f0-437f67baffac';
const LEGACY_TEST_COACH_A_ID='74e1b0cf-10ff-46b4-86ca-d0287d24076d';

test('les identités stables attribuent le bon planning aux comptes coach authentifiés', () => {
  assert.equal(getCoachScheduleType({id:COACH_A_ID,role:'coach'},{id:COACH_A_ID}),'coach_a');
  assert.equal(getCoachScheduleType({id:COACH_B_ID,role:'coach'},{id:COACH_B_ID}),'coach_b');
  assert.equal(getCoachScheduleType({id:TEST_COACH_A_ID,role:'coach'},{id:TEST_COACH_A_ID}),'coach_a');
  assert.equal(getCoachScheduleType({id:TEST_COACH_B_ID,role:'coach'},{id:TEST_COACH_B_ID}),'coach_b');
  assert.equal(getCoachScheduleType({id:LEGACY_TEST_COACH_A_ID,role:'coach'},{id:LEGACY_TEST_COACH_A_ID}),null);
});

test('un joueur, une identité incohérente ou un compte coach non référencé ne reçoit aucun planning', () => {
  assert.equal(getCoachScheduleType({id:COACH_A_ID,role:'player'},{id:COACH_A_ID}),null);
  assert.equal(getCoachScheduleType({id:COACH_B_ID,role:'coach'},{id:COACH_A_ID}),null);
  assert.equal(getCoachScheduleType({id:'00000000-0000-0000-0000-000000000000',role:'coach'},{id:'00000000-0000-0000-0000-000000000000'}),null);
  assert.equal(getCoachScheduleType({id:COACH_B_ID,role:'coach'},null),null);
});

test('les trois gardes SQL utilisent le même identifiant stable pour Margaux, sans dépendance e-mail', () => {
  const sql=readFileSync(new URL('../../supabase/migrations/20261219125759_atomic_group_series_creation_and_coach_schedule_identity.sql',import.meta.url),'utf8');
  assert.equal((sql.match(new RegExp(COACH_B_ID,'g'))||[]).length,4);
  assert.equal((sql.match(new RegExp(TEST_COACH_B_ID,'g'))||[]).length,4);
  assert.match(sql,new RegExp(COACH_A_ID));
  assert.match(sql,new RegExp(TEST_COACH_A_ID));
  assert.doesNotMatch(sql,/74e1b0cf-10ff-46b4-86ca-d0287d24076d|coach_schedule_type|@gmail\.com/i);
  assert.match(sql,/function public\.guard_coach_in_schedule_dates/);
  assert.match(sql,/function private\.validate_coach_b_group_schedule/);
  assert.match(sql,/function private\.validate_coach_b_group_session_schedule/);
});

test('les règles Coach B permettent les jours spécifiques du planning Margaux', () => {
  const tuesday=buildSeriesOccurrences({id:'b-tue-kids',coach_id:COACH_B_ID,title:'Enfants mardi',audience:'enfants',weekday:2,start_time:'17:30',end_time:'19:00',court_count:1,target_sessions:30,season_start:'2026-12-08',season_end:'2026-12-15'},{coachType:'coach_b'});
  const saturday=buildSeriesOccurrences({id:'b-sat-adults',coach_id:COACH_B_ID,title:'Adultes samedi',audience:'adultes',weekday:6,start_time:'09:30',end_time:'11:00',court_count:1,target_sessions:28,season_start:'2027-05-08',season_end:'2027-05-08'},{coachType:'coach_b'});
  assert.deepEqual(tuesday.map(row=>row.session_date),['2026-12-08','2026-12-15']);
  assert.deepEqual(saturday.map(row=>row.session_date),['2027-05-08']);
});

test('la migration finale ne supprime aucune table et conserve la RPC idempotente', () => {
  const migration=readFileSync(new URL('../../supabase/migrations/20261219131347_restore_group_series_creation_idempotency.sql',import.meta.url),'utf8');
  assert.doesNotMatch(migration,/drop\s+table/i);
  assert.match(migration,/create or replace function public\.create_group_course_series_with_sessions\(\s*p_request_id uuid/i);
});

test('l’archivage des séries est atomique et conserve les séances passées', () => {
  const migration=readFileSync(new URL('../../supabase/migrations/20261219131347_restore_group_series_creation_idempotency.sql',import.meta.url),'utf8');
  const start=migration.indexOf('create or replace function public.archive_group_course_series');
  assert.ok(start>=0);
  const fn=migration.slice(start);
  assert.match(fn,/security invoker/i);
  assert.match(fn,/auth\.uid\(\)/);
  assert.match(fn,/status = 'scheduled'/);
  assert.match(fn,/session_date >= \(now\(\) at time zone 'Europe\/Paris'\)::date/);
  assert.doesNotMatch(fn,/delete from public\.group_sessions/i);
  const service=readFileSync(new URL('../services/data.js',import.meta.url),'utf8');
  const serviceStart=service.indexOf('async deleteGroupSeries');
  const serviceEnd=service.indexOf('async setGroupCourseRainDay',serviceStart);
  const method=service.slice(serviceStart,serviceEnd);
  assert.match(method,/rpc\('archive_group_course_series'/);
  assert.doesNotMatch(method,/\.from\('group_sessions'\)/);
});
