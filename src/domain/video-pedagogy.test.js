import test from 'node:test';
import assert from 'node:assert/strict';
import { findVideoCurriculumMatches } from './video-pedagogy.js';

test('matches an exact tennis criterion to the Coach In curriculum and builds a session sequence',()=>{
 const matches=findVideoCurriculumMatches('Coup droit','Prise de balle trop basse');
 assert.ok(matches.length>0);
 assert.equal(matches[0].match_type,'theme_and_criterion');
 assert.ok(matches[0].objective.intent);
 assert.ok(matches[0].objective.success);
 assert.ok(matches[0].activities.length>=3);
 assert.ok(matches[0].activities.every(item=>Number(item.minutes)>0));
});
test('does not invent a curriculum match for an unknown criterion',()=>{
 assert.deepEqual(findVideoCurriculumMatches('Coup droit','Angle biomécanique non référencé'),[]);
});
test('can use the exact criterion even when the selected theme label differs',()=>{
 const matches=findVideoCurriculumMatches('CD','Prise de balle trop basse');
 assert.ok(matches.length>0);
 assert.equal(matches[0].match_type,'criterion_only');
});
