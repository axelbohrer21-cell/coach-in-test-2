import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoachSeason, isCoachSeasonRangeActive } from './seasons.js';
test('la saison démarre le deuxième lundi de septembre',()=>{
 assert.deepEqual(getCoachSeason('2026-09-13'),{start:'2025-09-08',end:'2026-06-21',year:2025,label:'2025–2026'});
 assert.deepEqual(getCoachSeason('2026-09-14'),{start:'2026-09-14',end:'2027-06-20',year:2026,label:'2026–2027'});
 assert.deepEqual(getCoachSeason('2027-09-13'),{start:'2027-09-13',end:'2028-06-18',year:2027,label:'2027–2028'});
 assert.deepEqual(getCoachSeason('2028-09-11'),{start:'2028-09-11',end:'2029-06-17',year:2028,label:'2028–2029'});
 assert.deepEqual(getCoachSeason('2029-09-10'),{start:'2029-09-10',end:'2030-06-16',year:2029,label:'2029–2030'});
});
test('les limites de saison sont stables',()=>{
 assert.equal(getCoachSeason('2027-06-20').start,'2026-09-14');
 assert.equal(getCoachSeason('2027-06-21').start,'2026-09-14');
 assert.equal(getCoachSeason('2027-09-12').start,'2026-09-14');
 assert.equal(getCoachSeason('2027-09-13').start,'2027-09-13');
});
test('rejette une date invalide',()=>assert.throws(()=>getCoachSeason('pas-une-date'),/Date de saison invalide/));


test('les séries commencées en cours de saison restent visibles et les saisons voisines sont isolées',()=>{
 const current=getCoachSeason('2026-12-16');
 assert.equal(isCoachSeasonRangeActive({season_start:'2026-12-05',season_end:'2027-06-20'},current),true);
 assert.equal(isCoachSeasonRangeActive({season_start:'2025-09-08',season_end:'2026-06-21'},current),false);
 assert.equal(isCoachSeasonRangeActive({season_start:'2027-09-13',season_end:'2028-06-18'},current),false);
});
