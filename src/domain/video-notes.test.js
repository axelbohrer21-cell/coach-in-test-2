import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVideoTimestampNotes, createVideoTimestampNote, formatVideoTimestamp } from './video-notes.js';

test('normalizes, trims, limits and sorts timestamped comments',()=>{
  const rows=normalizeVideoTimestampNotes([{id:'b',timestamp:4.123,text:'  Appui à revoir  '},{id:'a',timestamp:1,text:'Préparation'},{timestamp:-1,text:'invalid'},{timestamp:2,text:'  '}]);
  assert.deepEqual(rows.map(row=>[row.timestamp,row.text]),[[1,'Préparation'],[4.12,'Appui à revoir']]);
});
test('creates notes only for valid video positions and non-empty text',()=>{
  assert.equal(createVideoTimestampNote([],601,'Commentaire','id','now'),null);
  assert.equal(createVideoTimestampNote([],2,'   ','id','now'),null);
  assert.deepEqual(createVideoTimestampNote([],2.345,'  Split-step  ','id','now'),{id:'id',timestamp:2.35,text:'Split-step',phase:'',created_at:'now'});
});
test('formats a timestamp for a video seek control',()=>{
  assert.equal(formatVideoTimestamp(65.239),'01:05.24');
  assert.equal(formatVideoTimestamp(-1),'—');
});

test('preserves only known tennis phases on timestamped comments',()=>{
 const rows=normalizeVideoTimestampNotes([{id:'p',timestamp:3,text:'Contact devant',phase:'contact'},{id:'x',timestamp:4,text:'Autre',phase:'unknown'}]);
 assert.equal(rows[0].phase,'contact');assert.equal(rows[1].phase,'');
 assert.equal(createVideoTimestampNote([],3,'Contact','id','now','contact').phase,'contact');
 assert.equal(createVideoTimestampNote([],3,'Contact','id','now','unknown'),null);
});
