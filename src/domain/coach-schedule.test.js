import test from 'node:test';
import assert from 'node:assert/strict';
import { getCoachScheduleType } from './coach-schedule.js';

test('le planning est déterminé par l’identifiant stable du profil coach',()=>{
 assert.equal(getCoachScheduleType({id:'74e1b0cf-10ff-46b4-86ca-d0287d24076d',role:'coach',first_name:'Autre prénom',email:'autre@example.com'}),'coach_a');
 assert.equal(getCoachScheduleType({id:'e9aae5ee-3731-4a28-a023-85567724b674',role:'coach',first_name:'Autre prénom',email:'autre@example.com'}),'coach_b');
});

test('un joueur ou un coach non référencé ne reçoit aucun planning coach par défaut',()=>{
 assert.equal(getCoachScheduleType({id:'e9aae5ee-3731-4a28-a023-85567724b674',role:'player'}),null);
 assert.equal(getCoachScheduleType({id:'00000000-0000-0000-0000-000000000000',role:'coach'}),null);
 assert.equal(getCoachScheduleType(null,{id:'74e1b0cf-10ff-46b4-86ca-d0287d24076d'}),null);
});
