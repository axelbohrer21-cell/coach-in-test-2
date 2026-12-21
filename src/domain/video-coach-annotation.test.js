import test from "node:test";
import assert from "node:assert/strict";
import { validateCoachVideoAnnotation, createCoachFeedbackSnapshot, summarizeCoachFeedbackCorpus } from "./video-coach-annotation.js";

const validAnnotation = () => ({
  schema_version: "1.0.0",
  clip: { clip_id: "clip-001", duration_ms: 12000, consent_status: "documented" },
  gesture: { gesture_id: "forehand", coach_confirmed: true },
  camera_view: "lateral",
  phases: [
    { phase_id: "preparation", start_ms: 500, end_ms: 3000, visibility: "visible", confidence: "certain", annotator_id: "coach-a" },
    { phase_id: "acceleration", start_ms: 3000, end_ms: 5200, visibility: "visible", confidence: "probable", annotator_id: "coach-a" }
  ],
  events: [
    { event_id: "ball_racket_contact", timestamp_ms: 5200, status: "confirmed", confidence: "certain", evidence_type: ["tracked_racket","tracked_ball"], annotator_id: "coach-a" }
  ]
});

test("accepts a coherent coach annotation", () => {
  assert.deepEqual(validateCoachVideoAnnotation(validAnnotation()), { valid: true, errors: [] });
});

test("rejects a phase outside the clip", () => {
  const annotation = validAnnotation();
  annotation.phases[1].end_ms = 13000;
  assert.ok(validateCoachVideoAnnotation(annotation).errors.some(error => error.code === "phase_out_of_bounds"));
});

test("rejects overlapping phases", () => {
  const annotation = validAnnotation();
  annotation.phases[1].start_ms = 2500;
  assert.ok(validateCoachVideoAnnotation(annotation).errors.some(error => error.code === "phase_order_or_overlap"));
});

test("requires both racket and ball tracking for confirmed contact", () => {
  const annotation = validAnnotation();
  annotation.events[0].evidence_type = ["tracked_racket"];
  assert.ok(validateCoachVideoAnnotation(annotation).errors.some(error => error.code === "contact_evidence_incomplete"));
});

test("rejects event timestamps beyond clip duration", () => {
  const annotation = validAnnotation();
  annotation.events[0].timestamp_ms = 12001;
  assert.ok(validateCoachVideoAnnotation(annotation).errors.some(error => error.code === "event_out_of_bounds"));
});


test("stores explicit coach feedback as an append-only, coach-scoped history event", () => {
  const history = createCoachFeedbackSnapshot({
    analysisId: "analysis-1",
    coachId: "coach-a",
    gestureId: "forehand",
    now: "2026-12-21T12:00:00.000Z",
    id: "feedback-1",
    checklist: [
      { criterion: "Préparation", status: "validated", coach_note: "Rotation coordonnée observée." },
      { criterion: "Contact", status: "to_work", coach_note: "Stabiliser le point de contact." },
      { criterion: "Angle", status: "to_review", coach_note: "" }
    ]
  });
  assert.equal(history.length, 1);
  assert.equal(history[0].coach_id, "coach-a");
  assert.equal(history[0].training_eligible, true);
  assert.equal(history[0].entries.length, 2);
  assert.equal(history[0].entries[0].status, "validated");
});

test("rejects feedback without coach or analysis identity and empty decisions", () => {
  assert.throws(() => createCoachFeedbackSnapshot({ analysisId: "a", coachId: "", checklist: [] }));
  assert.throws(() => createCoachFeedbackSnapshot({ analysisId: "a", coachId: "coach-a", checklist: [{ criterion: "Préparation", status: "to_review" }] }));
});

test("keeps only the latest 100 feedback events", () => {
  const previous = Array.from({ length: 100 }, (_, index) => ({ feedback_id: "old-" + index }));
  const history = createCoachFeedbackSnapshot({
    analysisId: "analysis-1", coachId: "coach-a", gestureId: "forehand",
    checklist: [{ criterion: "Préparation", status: "validated", coach_note: "OK" }],
    previous, id: "new-feedback"
  });
  assert.equal(history.length, 100);
  assert.equal(history.at(-1).feedback_id, "new-feedback");
  assert.equal(history[0].feedback_id, "old-1");
});

test("builds a private evidence view from validated coach notes only", () => {
  const analyses = [
    { id: "a1", coach_id: "coach-a", analysis_result: { coach_feedback_history: [
      { coach_id: "coach-a", analysis_id: "a1", gesture_id: "forehand", training_policy: "coach_confirmed_only_no_automatic_model_training", entries: [
        { criterion_id: "prep", criterion: "Préparation", status: "validated", coach_note: "Rotation stable." },
        { criterion_id: "contact", criterion: "Contact", status: "to_work", coach_note: "À corriger." }
      ] },
      { coach_id: "coach-b", analysis_id: "a1", gesture_id: "forehand", training_policy: "coach_confirmed_only_no_automatic_model_training", entries: [
        { criterion_id: "prep", criterion: "Préparation", status: "validated", coach_note: "Autre coach." }
      ] }
    ] } },
    { id: "a2", coach_id: "coach-b", analysis_result: { coach_feedback_history: [] } }
  ];
  const corpus = summarizeCoachFeedbackCorpus(analyses, "coach-a");
  assert.equal(corpus.length, 1);
  assert.equal(corpus[0].coach_id, "coach-a");
  assert.equal(corpus[0].coach_note, "Rotation stable.");
});
