/**
 * Référentiel pédagogique des phases observables des gestes de tennis.
 * Les événements sont des fenêtres/repères candidats, pas des vérités biomécaniques.
 * Une caméra monoculaire 2D ne permet pas de certifier le contact balle-raquette.
 */
export const TENNIS_STROKE_LIBRARY_VERSION = "1.0.0";

const common = {
  evidencePolicy: "landmark_kinematics",
  confidencePolicy: "require_visible_landmarks_and_temporal_consistency",
};

export const TENNIS_STROKE_LIBRARY = {
  forehand: {
    id: "forehand", label: "Coup droit", family: "groundstroke",
    phases: [
      { id: "ready", label: "Position d'attente", order: 1, cues: ["base d'appuis disponible", "genoux fléchis", "raquette devant le corps"], landmarks: ["shoulders", "hips", "knees", "wrists"] },
      { id: "unit_turn", label: "Préparation / rotation", order: 2, cues: ["rotation coordonnée épaules-bassin", "raquette emmenée en arrière", "orientation des appuis adaptée à la trajectoire"], landmarks: ["shoulders", "hips", "dominant_wrist", "ankles"] },
      { id: "loading", label: "Armement et placement", order: 3, cues: ["distance au point de frappe", "transfert ou chargement des appuis", "séparation épaules-bassin observable"], landmarks: ["hips", "shoulders", "knees", "ankles", "dominant_elbow"] },
      { id: "forward_swing", label: "Accélération", order: 4, cues: ["rotation du bassin et du tronc", "progression du bras et de la raquette vers l'avant"], landmarks: ["hips", "shoulders", "dominant_elbow", "dominant_wrist"] },
      { id: "contact_window", label: "Fenêtre de frappe", order: 5, cues: ["bras et raquette dans la zone de frappe", "point de contact généralement en avant du corps selon la situation"], landmarks: ["shoulders", "hips", "dominant_elbow", "dominant_wrist"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "follow_through", label: "Accompagnement", order: 6, cues: ["décélération progressive", "continuité du geste", "équilibre et possibilité de replacement"], landmarks: ["dominant_shoulder", "dominant_elbow", "dominant_wrist", "hips", "ankles"] },
      { id: "recovery", label: "Replacement", order: 7, cues: ["retour vers une base dynamique", "réorientation vers le jeu"], landmarks: ["hips", "knees", "ankles"] },
    ],
    variations: ["stance_neutral", "stance_open", "stance_closed", "inside_out", "inside_in", "approach"],
  },
  backhand_two_handed: {
    id: "backhand_two_handed", label: "Revers à deux mains", family: "groundstroke",
    phases: [
      { id: "ready", label: "Position d'attente", order: 1, cues: ["base dynamique", "raquette devant le corps"], landmarks: ["shoulders", "hips", "knees", "wrists"] },
      { id: "unit_turn", label: "Préparation / rotation", order: 2, cues: ["rotation des épaules et du bassin", "deux mains gardant la raquette", "placement des appuis"], landmarks: ["shoulders", "hips", "wrists", "ankles"] },
      { id: "loading", label: "Armement et placement", order: 3, cues: ["distance au point de frappe", "organisation des appuis", "préparation du tronc"], landmarks: ["hips", "shoulders", "knees", "ankles"] },
      { id: "forward_swing", label: "Accélération", order: 4, cues: ["rotation du tronc", "progression coordonnée des deux bras"], landmarks: ["hips", "shoulders", "elbows", "wrists"] },
      { id: "contact_window", label: "Fenêtre de frappe", order: 5, cues: ["zone de frappe devant ou proche du plan du corps selon la situation", "coordination des deux mains"], landmarks: ["shoulders", "elbows", "wrists"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "follow_through", label: "Accompagnement", order: 6, cues: ["continuité du mouvement", "décélération et équilibre"], landmarks: ["shoulders", "elbows", "wrists", "hips"] },
      { id: "recovery", label: "Replacement", order: 7, cues: ["retour vers une base dynamique"], landmarks: ["hips", "knees", "ankles"] },
    ],
    variations: ["stance_neutral", "stance_open", "stance_closed", "high_ball", "low_ball"],
  },
  backhand_one_handed: {
    id: "backhand_one_handed", label: "Revers à une main", family: "groundstroke",
    phases: [
      { id: "ready", label: "Position d'attente", order: 1, cues: ["base dynamique", "main libre pouvant accompagner la préparation"], landmarks: ["shoulders", "hips", "knees", "wrists"] },
      { id: "unit_turn", label: "Préparation / rotation", order: 2, cues: ["rotation du tronc", "main libre aidant à guider la raquette", "bras de frappe préparé"], landmarks: ["shoulders", "hips", "dominant_elbow", "wrists"] },
      { id: "loading", label: "Armement et placement", order: 3, cues: ["séparation épaules-bassin", "organisation des appuis", "distance de frappe"], landmarks: ["shoulders", "hips", "knees", "ankles", "dominant_wrist"] },
      { id: "forward_swing", label: "Accélération", order: 4, cues: ["rotation et transfert coordonnés", "extension du bras de frappe"], landmarks: ["hips", "shoulders", "dominant_elbow", "dominant_wrist"] },
      { id: "contact_window", label: "Fenêtre de frappe", order: 5, cues: ["bras de frappe organisé", "zone de contact devant le corps selon la situation"], landmarks: ["shoulders", "dominant_elbow", "dominant_wrist"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "follow_through", label: "Accompagnement", order: 6, cues: ["poursuite contrôlée du bras", "équilibre du tronc"], landmarks: ["shoulders", "dominant_elbow", "dominant_wrist", "hips"] },
      { id: "recovery", label: "Replacement", order: 7, cues: ["retour vers une base dynamique"], landmarks: ["hips", "knees", "ankles"] },
    ],
    variations: ["stance_neutral", "stance_open", "stance_closed", "slice"],
  },
  serve: {
    id: "serve", label: "Service", family: "overhead",
    phases: [
      { id: "start", label: "Position de départ", order: 1, cues: ["équilibre initial", "organisation des appuis", "coordination des bras"], landmarks: ["shoulders", "hips", "knees", "ankles", "wrists"] },
      { id: "ball_release", label: "Lancer de balle", order: 2, cues: ["élévation du bras lanceur", "début de la montée du bras de frappe"], landmarks: ["non_dominant_wrist", "dominant_wrist", "shoulders"], event: "ball_release_candidate", limitation: "La balle doit être suivie séparément pour confirmer le lâcher." },
      { id: "loading", label: "Chargement / trophy position", order: 3, cues: ["flexion des jambes", "orientation du tronc", "bras lanceur élevé", "bras de frappe armé"], landmarks: ["knees", "hips", "shoulders", "elbows", "wrists"] },
      { id: "racket_drop", label: "Racket drop / armé maximal", order: 4, cues: ["rotation externe de l'épaule estimable avec prudence", "raquette descendant derrière le corps", "extension coordonnée des jambes"], landmarks: ["dominant_shoulder", "dominant_elbow", "dominant_wrist", "hips", "knees"], event: "racket_low_point_candidate" },
      { id: "acceleration", label: "Accélération vers la balle", order: 5, cues: ["extension des jambes", "rotation du tronc", "élévation et extension du bras"], landmarks: ["ankles", "knees", "hips", "shoulders", "dominant_elbow", "dominant_wrist"] },
      { id: "contact_window", label: "Fenêtre de contact", order: 6, cues: ["extension du corps vers le haut", "bras de frappe élevé", "point de contact au-dessus et devant selon la morphologie"], landmarks: ["hips", "shoulders", "dominant_elbow", "dominant_wrist"], event: "contact_candidate", limitation: "Ne confirmer qu'avec suivi synchronisé balle-raquette et raquette." },
      { id: "deceleration", label: "Décélération", order: 7, cues: ["freinage progressif du bras", "rotation qui se poursuit"], landmarks: ["dominant_shoulder", "dominant_elbow", "dominant_wrist", "hips"] },
      { id: "finish", label: "Finition et équilibre", order: 8, cues: ["atterrissage contrôlé", "équilibre et reprise d'appuis"], landmarks: ["hips", "knees", "ankles", "shoulders"] },
    ],
    variations: ["platform", "pinpoint", "flat", "slice", "kick"],
  },
  volley_forehand: {
    id: "volley_forehand", label: "Volée de coup droit", family: "net",
    phases: [
      { id: "ready", label: "Position d'attente", order: 1, cues: ["raquette devant", "appuis dynamiques", "split-step si visible"], landmarks: ["shoulders", "elbows", "wrists", "knees", "ankles"] },
      { id: "compact_prep", label: "Préparation courte", order: 2, cues: ["rotation d'épaules limitée", "tête de raquette préparée tôt", "main non dominante stabilisatrice"], landmarks: ["shoulders", "elbows", "wrists"] },
      { id: "step", label: "Pas et transfert", order: 3, cues: ["appui vers la balle", "stabilité du tronc"], landmarks: ["hips", "knees", "ankles"] },
      { id: "contact_window", label: "Fenêtre de contact", order: 4, cues: ["contact devant le corps selon la trajectoire", "poignet et tête de raquette stables"], landmarks: ["shoulders", "elbow", "wrist"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "compact_finish", label: "Accompagnement compact", order: 5, cues: ["amplitude réduite", "équilibre et reprise"], landmarks: ["shoulders", "elbow", "wrist", "hips"] },
    ],
    variations: ["block", "punch", "half_volley"],
  },
  volley_backhand: {
    id: "volley_backhand", label: "Volée de revers", family: "net",
    phases: [
      { id: "ready", label: "Position d'attente", order: 1, cues: ["raquette devant", "appuis dynamiques"], landmarks: ["shoulders", "elbows", "wrists", "knees", "ankles"] },
      { id: "compact_prep", label: "Préparation courte", order: 2, cues: ["rotation d'épaules", "préparation précoce", "tête de raquette organisée"], landmarks: ["shoulders", "elbows", "wrists"] },
      { id: "step", label: "Pas et transfert", order: 3, cues: ["appui vers la balle", "stabilité du tronc"], landmarks: ["hips", "knees", "ankles"] },
      { id: "contact_window", label: "Fenêtre de contact", order: 4, cues: ["contact devant le corps selon la trajectoire", "stabilité de la face de raquette"], landmarks: ["shoulders", "elbow", "wrist"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "compact_finish", label: "Accompagnement compact", order: 5, cues: ["amplitude réduite", "équilibre et reprise"], landmarks: ["shoulders", "elbow", "wrist", "hips"] },
    ],
    variations: ["block", "punch", "half_volley"],
  },
  smash: {
    id: "smash", label: "Smash", family: "overhead",
    phases: [
      { id: "tracking", label: "Lecture et déplacement", order: 1, cues: ["orientation sous la trajectoire", "ajustement des appuis"], landmarks: ["shoulders", "hips", "knees", "ankles"] },
      { id: "loading", label: "Armement", order: 2, cues: ["rotation du tronc", "bras de frappe armé", "bras libre aidant au repérage"], landmarks: ["shoulders", "hips", "elbows", "wrists"] },
      { id: "acceleration", label: "Accélération", order: 3, cues: ["extension et rotation coordonnées", "projection vers le haut"], landmarks: ["hips", "shoulders", "dominant_elbow", "dominant_wrist"] },
      { id: "contact_window", label: "Fenêtre de contact", order: 4, cues: ["bras élevé", "contact au-dessus et devant selon la trajectoire"], landmarks: ["shoulders", "dominant_elbow", "dominant_wrist"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "follow_through", label: "Finition", order: 5, cues: ["décélération", "équilibre et replacement"], landmarks: ["shoulders", "elbows", "wrists", "hips", "ankles"] },
    ],
    variations: ["jump_smash", "standing_smash", "bounce_smash"],
  },
  slice: {
    id: "slice", label: "Slice de fond de court", family: "groundstroke",
    phases: [
      { id: "ready", label: "Position d'attente", order: 1, cues: ["base dynamique"], landmarks: ["hips", "knees", "ankles"] },
      { id: "unit_turn", label: "Préparation", order: 2, cues: ["rotation du tronc", "raquette préparée avec plan de frappe adapté"], landmarks: ["shoulders", "hips", "elbows", "wrists"] },
      { id: "racket_path", label: "Trajectoire de raquette", order: 3, cues: ["mouvement généralement descendant et vers l'avant", "inclinaison de raquette non déductible de façon fiable sans voir la raquette"], landmarks: ["shoulders", "elbow", "wrist"] },
      { id: "contact_window", label: "Fenêtre de frappe", order: 4, cues: ["zone de contact devant le corps selon la balle"], landmarks: ["shoulders", "elbow", "wrist"], event: "contact_candidate", limitation: "Le contact réel exige une détection synchronisée balle-raquette." },
      { id: "follow_through", label: "Accompagnement", order: 5, cues: ["finition contrôlée", "équilibre"], landmarks: ["shoulders", "elbows", "wrists", "hips"] },
      { id: "recovery", label: "Replacement", order: 6, cues: ["retour vers une base dynamique"], landmarks: ["hips", "knees", "ankles"] },
    ],
    variations: ["forehand_slice", "backhand_slice", "defensive_slice", "approach_slice"],
  },
};

export function getTennisStrokeProfile(strokeId) {
  return TENNIS_STROKE_LIBRARY[String(strokeId || "").trim()] || null;
}

export function listTennisStrokeProfiles() {
  return Object.values(TENNIS_STROKE_LIBRARY).map(({ id, label, family, phases }) => ({
    id, label, family, phaseCount: phases.length,
  }));
}

export function buildStrokeMomentCandidates(strokeId, frames = []) {
  const profile = getTennisStrokeProfile(strokeId);
  if (!profile || !Array.isArray(frames) || frames.length < 3) return [];
  const usable = frames.filter(frame => Number.isFinite(Number(frame.timestamp)) && Array.isArray(frame.landmarks));
  if (usable.length < 3) return [];
  const start = Number(usable[0].timestamp), end = Number(usable[usable.length - 1].timestamp);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  const at = ratio => {
    const target = start + (end - start) * ratio;
    return usable.reduce((best, frame) => Math.abs(Number(frame.timestamp) - target) < Math.abs(Number(best.timestamp) - target) ? frame : best, usable[0]);
  };
  // Temporal priors only nominate review windows; actual event timing must be
  // refined using racket/ball tracking and phase-specific kinematic evidence.
  const ratios = profile.family === "overhead"
    ? [0.06, 0.18, 0.34, 0.5, 0.64, 0.76, 0.88, 0.96]
    : profile.family === "net"
      ? [0.08, 0.28, 0.48, 0.66, 0.86]
      : [0.06, 0.2, 0.36, 0.52, 0.68, 0.84, 0.96];
  return profile.phases.map((phase, index) => {
    const frame = at(ratios[Math.min(index, ratios.length - 1)]);
    return {
      phase_id: phase.id,
      label: phase.label,
      timestamp: Number(Number(frame.timestamp).toFixed(3)),
      candidate_only: true,
      confidence: 0,
      evidence_status: "temporal_prior_only",
      cues_to_check: phase.cues,
      required_landmarks: phase.landmarks,
      event: phase.event || null,
      limitation: phase.limitation || "Repère pédagogique indicatif ; vérifier le geste réel et le contexte.",
    };
  });
}
