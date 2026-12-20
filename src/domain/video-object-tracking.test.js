import test from "node:test";
import assert from "node:assert/strict";
import { alignBallRacketObservations, proposeBallRacketContact } from "./video-object-tracking.js";

const point = (timestamp_ms, x, y, visibility=1) => ({timestamp_ms,x,y,visibility});

test("aligne balle et raquette sur les horodatages les plus proches", () => {
  const pairs = alignBallRacketObservations(
    [point(100,0.5,0.5),point(200,0.6,0.5)],
    [point(110,0.51,0.5),point(240,0.7,0.5)],
    {maxTimestampDeltaMs:20}
  );
  assert.equal(pairs.length,1);
  assert.equal(pairs[0].timestamp_ms,105);
  assert.equal(pairs[0].delta_ms,10);
});

test("propose une proximité sans jamais confirmer le contact", () => {
  const result = proposeBallRacketContact(
    [point(100,0.5,0.5),point(200,0.6,0.5)],
    [point(100,0.51,0.5),point(200,0.9,0.9)]
  );
  assert.equal(result.status,"proximity_candidate");
  assert.equal(result.candidate.timestamp_ms,100);
  assert.equal(result.coach_confirmation_required,true);
  assert.ok(result.limitations.some(item=>item.includes("ne prouve pas")));
});

test("ne propose rien lorsque les observations sont trop éloignées dans le temps", () => {
  const result = proposeBallRacketContact([point(100,0.5,0.5)],[point(300,0.5,0.5)]);
  assert.equal(result.status,"not_observable");
  assert.equal(result.candidate,null);
});

test("écarte les observations peu visibles", () => {
  const result = proposeBallRacketContact(
    [point(100,0.5,0.5,0.2)],
    [point(100,0.5,0.5,1)]
  );
  assert.equal(result.status,"not_observable");
});

test("ne crée pas de proximité lorsque les points sont éloignés", () => {
  const result = proposeBallRacketContact(
    [point(100,0.1,0.1)],
    [point(100,0.9,0.9)]
  );
  assert.equal(result.status,"no_proximity_candidate");
  assert.equal(result.candidate,null);
});

test("rejette les coordonnées hors image et les doublons temporels", () => {
  assert.throws(()=>alignBallRacketObservations([point(10,1.2,0.5)],[]),/invalide/);
  assert.throws(()=>alignBallRacketObservations([point(10,.2,.2),point(10,.3,.3)],[]),/même horodatage/);
});

test("rejette les seuils et paramètres invalides", () => {
  assert.throws(()=>proposeBallRacketContact([],[],{proximityThreshold:0}),/seuil/);
  assert.throws(()=>alignBallRacketObservations([],[],{maxTimestampDeltaMs:-1}),/Paramètres/);
});
