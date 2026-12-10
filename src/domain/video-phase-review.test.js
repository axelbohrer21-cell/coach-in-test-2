import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCoachPhaseReview, mergeReviewedVideoPhases, playerVisibleVideoPhases } from './video-phase-review.js';

const proposed=[
  {id:'phase-1',label:'Préparation',start_seconds:0,end_seconds:1,duration_seconds:1,status:'to_review',confidence:'faible'},
  {id:'phase-2',label:'Accélération',start_seconds:1,end_seconds:2,duration_seconds:1,status:'to_review',confidence:'faible'}
];
const values=[
  {label:'Préparation corrigée',start_seconds:'0.1',end_seconds:'0.9',status:'validated'},
  {label:'Accélération',start_seconds:'0.9',end_seconds:'1.8',status:'to_review'}
];

test('saves corrected phase labels and times without mutating automatic proposals',()=>{
 const review=buildCoachPhaseReview(proposed,values,{durationSeconds:3,reviewedBy:'coach-a',reviewedAt:'2026-12-10T10:00:00Z'});
 assert.equal(review.segments[0].label,'Préparation corrigée');
 assert.equal(review.segments[0].start_seconds,.1);
 assert.equal(review.segments[0].status,'validated');
 assert.equal(proposed[0].label,'Préparation');
 assert.equal(review.reviewed_by,'coach-a');
});

test('rejects empty labels, invalid bounds and times beyond video duration',()=>{
 for(const bad of [
  [{...values[0],label:' '},values[1]],
  [{...values[0],start_seconds:'-1'},values[1]],
  [{...values[0],end_seconds:'0'},values[1]],
  [{...values[0],end_seconds:'4'},values[1]]
 ]) assert.throws(()=>buildCoachPhaseReview(proposed,bad,{durationSeconds:3}));
});

test('rejects overlapping phases but accepts adjacent boundaries',()=>{
 assert.throws(()=>buildCoachPhaseReview(proposed,values.map((v,i)=>i?{...v,start_seconds:'.8'}:v),{durationSeconds:3}),/chevaucher/);
 assert.doesNotThrow(()=>buildCoachPhaseReview(proposed,values,{durationSeconds:3}));
});

test('merges coach corrections into the displayed timeline after reload',()=>{
 const review=buildCoachPhaseReview(proposed,values,{durationSeconds:3});
 const merged=mergeReviewedVideoPhases(proposed,review.segments);
 assert.equal(merged[0].start_seconds,.1);
 assert.equal(merged[0].label,'Préparation corrigée');
 assert.equal(proposed[0].start_seconds,0);
});

test('player sees only validated phases and only after explicit sharing',()=>{
 const review=buildCoachPhaseReview(proposed,values,{durationSeconds:3});
 assert.deepEqual(playerVisibleVideoPhases(review.segments,{shared:false}),[]);
 assert.deepEqual(playerVisibleVideoPhases(review.segments,{shared:true}).map(x=>x.id),['phase-1']);
});
