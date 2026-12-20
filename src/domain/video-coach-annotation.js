const ALLOWED_GESTURES = new Set(["forehand","backhand_two_handed","backhand_one_handed","slice","serve","volley_forehand","volley_backhand","smash","return","unknown"]);
const ALLOWED_EVIDENCE = new Set(["direct_visual","pose_2d","tracked_racket","tracked_ball","coach_context"]);

/**
 * Validation sémantique complémentaire au JSON Schema.
 * Les temps de ce document sont en millisecondes (contrairement aux timestamps
 * des frames MediaPipe, exprimés en secondes dans video-pose.js).
 */
export function validateCoachVideoAnnotation(annotation) {
  const errors = [];
  const add = (code, path, message) => errors.push({ code, path, message });
  if (!annotation || typeof annotation !== "object" || Array.isArray(annotation)) {
    return { valid: false, errors: [{ code: "invalid_document", path: "$", message: "L’annotation doit être un objet." }] };
  }
  const duration = annotation.clip?.duration_ms;
  if (!Number.isInteger(duration) || duration < 1 || duration > 20000) {
    add("invalid_duration", "clip.duration_ms", "La durée doit être comprise entre 1 et 20 000 ms.");
  }
  if (!annotation.clip?.clip_id) add("missing_clip_id", "clip.clip_id", "Identifiant de séquence obligatoire.");
  if (!["documented","pending","not_required"].includes(annotation.clip?.consent_status)) {
    add("invalid_consent_status", "clip.consent_status", "Statut de consentement invalide.");
  }
  if (!ALLOWED_GESTURES.has(annotation.gesture?.gesture_id)) {
    add("invalid_gesture", "gesture.gesture_id", "Geste absent ou non reconnu.");
  }
  if (typeof annotation.gesture?.coach_confirmed !== "boolean") {
    add("missing_coach_confirmation", "gesture.coach_confirmed", "La confirmation du coach doit être explicite.");
  }
  if (!Array.isArray(annotation.phases)) {
    add("invalid_phases", "phases", "Les phases doivent être une liste.");
  } else {
    let previousStart = -1;
    let previousEnd = -1;
    annotation.phases.forEach((phase, index) => {
      const path = `phases[${index}]`;
      if (!phase || typeof phase !== "object") { add("invalid_phase", path, "Phase invalide."); return; }
      if (!Number.isInteger(phase.start_ms) || !Number.isInteger(phase.end_ms)) {
        add("invalid_phase_time", path, "Les bornes de phase doivent être des entiers en millisecondes.");
        return;
      }
      if (phase.start_ms < 0 || phase.end_ms > duration || phase.start_ms >= phase.end_ms) {
        add("phase_out_of_bounds", path, "Une phase doit être non vide et rester dans la durée de la séquence.");
      }
      if (phase.start_ms < previousStart || (previousEnd >= 0 && phase.start_ms < previousEnd)) {
        add("phase_order_or_overlap", path, "Les phases doivent être chronologiques et ne pas se chevaucher.");
      }
      previousStart = phase.start_ms;
      previousEnd = phase.end_ms;
      if (!phase.phase_id || !phase.annotator_id) add("missing_phase_metadata", path, "Identifiant de phase et annotateur obligatoires.");
      if (!["visible","partial","occluded"].includes(phase.visibility)) add("invalid_visibility", path+".visibility", "Visibilité invalide.");
      if (!["certain","probable","uncertain"].includes(phase.confidence)) add("invalid_confidence", path+".confidence", "Niveau de confiance invalide.");
      if (Array.isArray(phase.evidence_type) && phase.evidence_type.some(item => !ALLOWED_EVIDENCE.has(item))) {
        add("invalid_evidence", path+".evidence_type", "Type de preuve non reconnu.");
      }
    });
  }
  if (!Array.isArray(annotation.events)) {
    add("invalid_events", "events", "Les événements doivent être une liste.");
  } else {
    annotation.events.forEach((event, index) => {
      const path = `events[${index}]`;
      if (!event || typeof event !== "object") { add("invalid_event", path, "Événement invalide."); return; }
      if (!Number.isInteger(event.timestamp_ms) || event.timestamp_ms < 0 || event.timestamp_ms > duration) {
        add("event_out_of_bounds", path+".timestamp_ms", "L’instant doit rester dans la durée de la séquence.");
      }
      if (!event.annotator_id) add("missing_annotator", path+".annotator_id", "Annotateur obligatoire.");
      if (event.status === "confirmed" && event.event_id === "ball_racket_contact") {
        const evidence = new Set(event.evidence_type || []);
        if (!evidence.has("tracked_racket") || !evidence.has("tracked_ball")) {
          add("contact_evidence_incomplete", path+".evidence_type", "Un contact confirmé exige le suivi visuel de la raquette ET de la balle.");
        }
      }
    });
  }
  return { valid: errors.length === 0, errors };
}
