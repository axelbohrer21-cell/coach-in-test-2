import test from "node:test";
import assert from "node:assert/strict";
import { intervalIoU, matchPhaseIntervals, evaluateVideoAnalysis, aggregateVideoBenchmarks } from "./video-analysis-benchmark.js";

test("interval IoU measures temporal overlap",()=>{
  assert.equal(intervalIoU({start_ms:0,end_ms:1000},{start_ms:500,end_ms:1500}),1/3);
});
test("phase matching is one-to-one and counts unmatched phases",()=>{
  const result=matchPhaseIntervals([{start_ms:0,end_ms:1000},{start_ms:2000,end_ms:3000}],[{start_ms:100,end_ms:900},{start_ms:4000,end_ms:5000}],0.5);
  assert.equal(result.matches.length,1); assert.equal(result.falseNegatives,1); assert.equal(result.falsePositives,1);
});
test("evaluation reports gesture, phase and event timing metrics",()=>{
  const reference={clip:{duration_ms:5000},gesture:{gesture_id:"forehand",coach_confirmed:true},phases:[{phase_id:"prep",start_ms:0,end_ms:1000}],events:[{event_id:"ball_racket_contact",timestamp_ms:1200,status:"confirmed"}]};
  const prediction={gesture_id:"forehand",phases:[{phase_id:"prep",start_ms:100,end_ms:1100}],events:[{event_id:"ball_racket_contact",timestamp_ms:1300}]};
  const result=evaluateVideoAnalysis(reference,prediction);
  assert.equal(result.gesture.correct,true); assert.equal(result.phases.tp,1); assert.equal(result.events.mean_absolute_error_ms,100);
});
test("unconfirmed coach gesture is excluded from accuracy",()=>{
  const result=evaluateVideoAnalysis({clip:{duration_ms:1000},gesture:{gesture_id:"forehand",coach_confirmed:false},phases:[],events:[]},{gesture_id:"backhand"});
  assert.equal(result.gesture.evaluated,false); assert.equal(result.gesture.correct,false);
});
test("aggregate avoids claiming gesture accuracy with no confirmed labels",()=>{
  const result=aggregateVideoBenchmarks([evaluateVideoAnalysis({clip:{duration_ms:1000},gesture:{gesture_id:"unknown",coach_confirmed:false},phases:[],events:[]},{})]);
  assert.equal(result.gesture.accuracy,null);
});

test("does not match different phase labels",()=>{
  const result=matchPhaseIntervals([{phase_id:"preparation",start_ms:0,end_ms:1000}],[{phase_id:"acceleration",start_ms:0,end_ms:1000}],0.5);
  assert.equal(result.matches.length,0); assert.equal(result.falseNegatives,1); assert.equal(result.falsePositives,1);
});
