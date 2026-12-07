import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPrivateSessionOccurrences} from './private-session-series.js';
test('répétition hebdomadaire',()=>assert.deepEqual(buildPrivateSessionOccurrences({startDate:'2027-01-04',endDate:'2027-01-25'}),['2027-01-04','2027-01-11','2027-01-18','2027-01-25']));
test('répétition une semaine sur deux',()=>assert.deepEqual(buildPrivateSessionOccurrences({startDate:'2027-01-04',endDate:'2027-02-01',frequency:'biweekly'}),['2027-01-04','2027-01-18','2027-02-01']));
test('dates et fréquences invalides refusées',()=>{assert.throws(()=>buildPrivateSessionOccurrences({startDate:'2027-02-01',endDate:'2027-01-01'}));assert.throws(()=>buildPrivateSessionOccurrences({startDate:'2027-01-01',endDate:'2027-02-01',frequency:'daily'}));});
