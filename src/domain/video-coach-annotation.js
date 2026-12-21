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


/**
 * Build a durable, coach-scoped feedback event from a reviewed checklist.
 * Only explicit coach decisions are retained; automatic model outputs are not
 * silently promoted to ground truth.
 */
export function createCoachFeedbackSnapshot({ analysisId, coachId, gestureId, checklist, previous = [], now = new Date().toISOString(), id = null }) {
  if (!String(analysisId || '').trim() || !String(coachId || '').trim()) {
    throw new Error('Une analyse et un coach identifiés sont nécessaires pour enregistrer le retour pédagogique.');
  }
  const allowed = new Set(['to_review', 'validated', 'to_work', 'not_observable']);
  const entries = (Array.isArray(checklist) ? checklist : []).map((item, index) => ({
    criterion_id: String(item?.criterion_id || item?.id || item?.key || ('criterion_' + (index + 1))).slice(0, 120),
    criterion: String(item?.criterion || item?.label || item?.name || 'Critère non nommé').trim().slice(0, 160),
    status: allowed.has(item?.status) ? item.status : 'to_review',
    coach_note: String(item?.coach_note || '').trim().slice(0, 500),
    evidence_reference: String(item?.evidence_reference || '').trim().slice(0, 120),
  })).filter(item => item.status !== 'to_review' || item.coach_note);
  if (!entries.length) throw new Error('Aucune décision ou observation du coach à conserver.');
  const snapshot = {
    feedback_id: String(id || (globalThis.crypto?.randomUUID?.() || ('feedback-' + Date.now()))).slice(0, 80),
    analysis_id: String(analysisId).slice(0, 80),
    coach_id: String(coachId).slice(0, 80),
    gesture_id: ALLOWED_GESTURES.has(gestureId) ? gestureId : 'unknown',
    source: 'coach_checklist',
    created_at: now,
    entries,
    training_eligible: entries.some(item => item.status === 'validated' && item.coach_note.length > 0),
    training_policy: 'coach_confirmed_only_no_automatic_model_training',
  };
  return [...(Array.isArray(previous) ? previous : []), snapshot].slice(-100);
}

/** Build a coach-private, validated-only evidence view. It is not a model-training dataset. */
export function summarizeCoachFeedbackCorpus(analyses = [], coachId = '') {
  const records = [];
  for (const analysis of Array.isArray(analyses) ? analyses : []) {
    if (!analysis || analysis.coach_id !== coachId) continue;
    const history = analysis.analysis_result?.coach_feedback_history;
    for (const event of Array.isArray(history) ? history : []) {
      if (event.coach_id !== coachId || event.training_policy !== 'coach_confirmed_only_no_automatic_model_training') continue;
      for (const entry of Array.isArray(event.entries) ? event.entries : []) {
        if (entry.status !== 'validated' || !entry.coach_note) continue;
        records.push({
          gesture_id: event.gesture_id || 'unknown',
          criterion_id: entry.criterion_id,
          criterion: entry.criterion,
          coach_note: entry.coach_note,
          source_analysis_id: event.analysis_id,
          coach_id: coachId,
          confirmed_at: event.created_at,
        });
      }
    }
  }
  return records;
}
