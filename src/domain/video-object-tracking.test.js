import test from "node:test";
import assert from "node:assert/strict";
import { alignBallRacketObservations, proposeBallRacketContact, trackSeededVideoObject, trackSeededVideoObjectBidirectional, trackSeededTennisObjects, trackDetectedObjectCandidates, combineRacketPointTracks, proposeBallRacketHeadProximity } from "./video-object-tracking.js";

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

function imageFrame(timestamp, centerX, centerY, radius = 3, visible = true) {
  const width = 64, height = 48;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const inside = visible && Math.hypot(x - centerX, y - centerY) <= radius;
      const value = inside ? 235 : 12;
      data[index] = value; data[index + 1] = value; data[index + 2] = value; data[index + 3] = 255;
    }
  }
  return { timestamp, width, height, data };
}

test("suit une balle initialisée par le coach avec un calcul local", () => {
  const frames = [imageFrame(0, 15, 20), imageFrame(.1, 19, 20), imageFrame(.2, 23, 21), imageFrame(.3, 27, 21)];
  const result = trackSeededVideoObject(frames, { x: 15 / 64, y: 20 / 48 }, { objectType: "ball" });
  assert.equal(result.status, "tracked_with_gaps");
  assert.equal(result.coach_seed_required, true);
  assert.equal(result.observations[0].status, "coach_seeded");
  assert.equal(result.observations.filter(item => item.status === "tracked").length, 3);
  assert.ok(Math.abs(result.observations[3].x - 27 / 64) < .04);
  assert.ok(result.observations.every(item => Number.isFinite(item.timestamp_ms)));
});

test("ne fabrique aucune position lorsque l'objet devient occulté", () => {
  const frames = [imageFrame(0, 15, 20), imageFrame(.1, 19, 20), imageFrame(.2, 0, 0, 3, false)];
  const result = trackSeededVideoObject(frames, { x: 15 / 64, y: 20 / 48 });
  assert.equal(result.observations[2].status, "not_observable");
  assert.equal(result.observations[2].x, null);
  assert.equal(result.observations[2].y, null);
});

test("demande une initialisation coach distincte pour la balle et la tête de raquette", () => {
  const frames = [imageFrame(0, 15, 20), imageFrame(.1, 19, 20)];
  const result = trackSeededTennisObjects(frames, { ball: { x: 15 / 64, y: 20 / 48 } });
  assert.equal(result.ball.status, "tracked_with_gaps");
  assert.equal(result.racket_head.status, "seed_required");
});

test("rejette les images mal formées et les coordonnées initiales invalides", () => {
  assert.equal(trackSeededVideoObject([], { x: .5, y: .5 }).status, "insufficient_data");
  assert.equal(trackSeededVideoObject([{ width: 20, height: 20, data: [] }], { x: .5, y: .5 }).status, "invalid_frames");
  assert.throws(() => trackSeededVideoObject([imageFrame(0, 15, 20)], { x: 2, y: .5 }), /normalisé/);
});

test("relie les détections locales de balle sans interpoler les images manquantes", () => {
  const result = trackDetectedObjectCandidates([
    { timestamp_ms: 0, detections: [{ x: .2, y: .4, confidence: .9 }] },
    { timestamp_ms: 100, detections: [{ x: .24, y: .42, confidence: .85 }] },
    { timestamp_ms: 200, detections: [] },
    { timestamp_ms: 300, detections: [{ x: .31, y: .44, confidence: .88 }] },
  ]);
  assert.equal(result.status, "detected_with_gaps");
  assert.equal(result.automatic_initialization, true);
  assert.equal(result.observations[2].status, "not_observable");
  assert.equal(result.observations[2].x, null);
  assert.equal(result.tracked_frames, 3);
  assert.equal(result.model_class, "sports ball");
});

test("does not claim a tennis ball when no sports-ball candidate is returned", () => {
  const result = trackDetectedObjectCandidates([
    { timestamp_ms: 0, detections: [{ x: .5, y: .5, confidence: .12 }] },
    { timestamp_ms: 100, detections: [] },
  ]);
  assert.equal(result.status, "not_detected");
  assert.equal(result.tracked_frames, 0);
});

test("rejects invalid object-detection tracking thresholds", () => {
  assert.throws(() => trackDetectedObjectCandidates([], { maxDistanceRatio: 0 }), /Paramètres/);
});

test("reconstruit un axe de raquette 2D à partir de la tête et du manche suivis", () => {
  const head = { observations: [
    { timestamp_ms: 100, x: .8, y: .4, confidence: .9 },
    { timestamp_ms: 200, x: .82, y: .42, confidence: .85 },
  ] };
  const handle = { observations: [
    { timestamp_ms: 110, x: .2, y: .5, confidence: .8 },
    { timestamp_ms: 205, x: .22, y: .52, confidence: .82 },
  ] };
  const result = combineRacketPointTracks(head, handle);
  assert.equal(result.status, "tracked_with_gaps");
  assert.equal(result.tracked_frames, 2);
  assert.ok(Number.isFinite(result.observations[0].angle_2d_deg));
  assert.ok(result.observations[0].length_image_ratio > 0);
  assert.equal(result.coach_seed_required, true);
});


test("ne propose une proximité balle-raquette que si tête et manche sont suivis", () => {
  const ball = { observations: [{ timestamp_ms: 100, x: .51, y: .5, confidence: .9, status: "detected" }] };
  const head = { observations: [{ timestamp_ms: 100, x: .5, y: .5, confidence: .9, status: "tracked" }] };
  const handle = { observations: [{ timestamp_ms: 105, x: .25, y: .5, confidence: .9, status: "tracked" }] };
  const result = proposeBallRacketHeadProximity(ball, head, handle);
  assert.equal(result.status, "proximity_candidates_available");
  assert.equal(result.candidate_count, 1);
  assert.equal(result.confirmed_count, 0);
  assert.equal(result.events[0].status, "proximity_candidate");
  assert.equal(result.events[0].confirmation, "coach_visual_review_required");
});

test("refuse de remplacer la tête de raquette manquante par le poignet ou une graine coach seule", () => {
  const ball = { observations: [{ timestamp_ms: 100, x: .51, y: .5, confidence: .9, status: "detected" }] };
  const head = { observations: [{ timestamp_ms: 100, x: .5, y: .5, confidence: .9, status: "coach_seeded" }] };
  const handle = { observations: [{ timestamp_ms: 105, x: .25, y: .5, confidence: .9, status: "tracked" }] };
  const result = proposeBallRacketHeadProximity(ball, head, handle);
  assert.equal(result.candidate_count, 0);
  assert.equal(result.confirmed_count, 0);
});

test("rejette une tête et un manche désynchronisés ou un axe incohérent", () => {
  const ball = { observations: [{ timestamp_ms: 100, x: .51, y: .5, confidence: .9, status: "detected" }] };
  const head = { observations: [{ timestamp_ms: 100, x: .5, y: .5, confidence: .9, status: "tracked" }] };
  const handle = { observations: [{ timestamp_ms: 300, x: .25, y: .5, confidence: .9, status: "tracked" }] };
  assert.equal(proposeBallRacketHeadProximity(ball, head, handle).candidate_count, 0);
  const farHandle = { observations: [{ timestamp_ms: 105, x: .95, y: .5, confidence: .9, status: "tracked" }] };
  assert.equal(proposeBallRacketHeadProximity(ball, head, farHandle).candidate_count, 0);
});

test("n'utilise pas une balle de faible confiance et rejette les paramètres invalides", () => {
  const ball = { observations: [{ timestamp_ms: 100, x: .51, y: .5, confidence: .1, status: "detected" }] };
  const head = { observations: [{ timestamp_ms: 100, x: .5, y: .5, confidence: .9, status: "tracked" }] };
  const handle = { observations: [{ timestamp_ms: 105, x: .25, y: .5, confidence: .9, status: "tracked" }] };
  assert.equal(proposeBallRacketHeadProximity(ball, head, handle).candidate_count, 0);
  assert.throws(() => proposeBallRacketHeadProximity(ball, head, handle, { proximityThreshold: 0 }), /invalides/);
});


test("utilise les observations de balle suivies localement par le coach", () => {
  const ball = { observations: [
    { timestamp_ms: 100, x: .51, y: .5, confidence: 1, status: "coach_seeded" },
    { timestamp_ms: 200, x: .52, y: .5, confidence: .9, status: "tracked" },
  ] };
  const head = { observations: [{ timestamp_ms: 200, x: .5, y: .5, confidence: .9, status: "tracked" }] };
  const handle = { observations: [{ timestamp_ms: 205, x: .25, y: .5, confidence: .9, status: "tracked" }] };
  const result = proposeBallRacketHeadProximity(ball, head, handle);
  assert.equal(result.candidate_count, 1);
  assert.equal(result.events[0].status, "proximity_candidate");
  assert.equal(result.confirmed_count, 0);
});

test("n'utilise pas une graine balle seule sans suivi ultérieur", () => {
  const ball = { observations: [
    { timestamp_ms: 100, x: .51, y: .5, confidence: 1, status: "coach_seeded" },
  ] };
  const head = { observations: [{ timestamp_ms: 100, x: .5, y: .5, confidence: .9, status: "tracked" }] };
  const handle = { observations: [{ timestamp_ms: 105, x: .25, y: .5, confidence: .9, status: "tracked" }] };
  const result = proposeBallRacketHeadProximity(ball, head, handle);
  assert.equal(result.candidate_count, 0);
  assert.equal(result.confirmed_count, 0);
});


test("suit l'objet avant et après l'image choisie par le coach", () => {
  const frames = [imageFrame(0, 15, 20), imageFrame(.1, 19, 20), imageFrame(.2, 23, 21), imageFrame(.3, 27, 21), imageFrame(.4, 31, 21)];
  const result = trackSeededVideoObjectBidirectional(frames, { x: 23 / 64, y: 21 / 48 }, { objectType: "ball", seedFrameIndex: 2 });
  assert.deepEqual(result.tracking_directions, ["backward", "forward"]);
  assert.equal(result.observations.length, 5);
  assert.equal(result.observations[2].status, "coach_seeded");
  assert.equal(result.tracked_frames, 4);
  assert.deepEqual(result.observations.map(item => item.timestamp_ms), [0,100,200,300,400]);
});


test("arrête le suivi après une perte et ne se recale pas sur un objet réapparu ailleurs", () => {
  const frames = [
    imageFrame(0, 15, 20),
    imageFrame(.1, 19, 20),
    imageFrame(.2, 0, 0, 3, false),
    imageFrame(.3, 43, 30),
    imageFrame(.4, 47, 30),
  ];
  const result = trackSeededVideoObject(frames, { x: 15 / 64, y: 20 / 48 });
  assert.equal(result.observations[2].status, "not_observable");
  assert.equal(result.observations[3].status, "not_observable");
  assert.equal(result.observations[4].status, "not_observable");
  assert.equal(result.observations[3].x, null);
  assert.equal(result.observations[4].y, null);
  assert.equal(result.observations[3].reason, "tracking_stopped_after_loss");
});
