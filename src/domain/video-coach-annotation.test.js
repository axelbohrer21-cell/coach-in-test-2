import test from "node:test";
import assert from "node:assert/strict";
import { validateCoachVideoAnnotation } from "./video-coach-annotation.js";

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
