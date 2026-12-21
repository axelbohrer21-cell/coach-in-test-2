const finite = value => typeof value === "number" && Number.isFinite(value);

/**
 * Corrèle les détections locales "sports ball" avec le poignet dominant.
 * Le poignet est uniquement un proxy de zone de main : il ne représente pas
 * la tête de raquette. Le résultat est donc un candidat de proximité à revoir,
 * jamais une preuve de contact ni une frappe confirmée.
 */
export function detectBallNearHandCandidates(poseFrames, ballTrack, {
  handedness = "right",
  maxTimestampDeltaMs = 50,
  maxDistanceImageRatio = 0.075,
  minimumBallConfidence = 0.35,
  minimumJointVisibility = 0.65
} = {}) {
  const empty = (status, reason) => ({
    status, events: [], candidate_count: 0, confirmed_count: 0,
    score_type: "geometric_proximity_not_contact_probability", reason,
    limitations: [
      "Le poignet n'est pas la tête de raquette.",
      "La proximité 2D ne prouve pas un contact balle-raquette.",
      "Le modèle détecte une classe générique sports ball, pas spécifiquement une balle de tennis."
    ]
  });
  if (!Array.isArray(poseFrames) || !Array.isArray(ballTrack?.observations)) {
    return empty("not_observable", "Données de pose ou trajectoire de balle indisponibles.");
  }
  const wristIndex = handedness === "left" ? 15 : 16;
  const maxDelta = Number(maxTimestampDeltaMs);
  const maxDistance = Number(maxDistanceImageRatio);
  if (!finite(maxDelta) || maxDelta < 0 || !finite(maxDistance) || maxDistance <= 0 || maxDistance > 0.25) {
    throw new RangeError("Paramètres de proximité balle-main invalides.");
  }
  const frames = poseFrames
    .filter(frame => finite(frame?.timestamp))
    .map(frame => ({ ...frame, timestamp_ms: Math.round(frame.timestamp * 1000) }))
    .sort((a, b) => a.timestamp_ms - b.timestamp_ms);
  const events = [], rejected = [];
  for (const ball of ballTrack.observations) {
    if (ball?.status !== "detected" || !finite(ball.x) || !finite(ball.y) ||
        !finite(ball.confidence) || ball.confidence < minimumBallConfidence) continue;
    let nearest = null, nearestDelta = Infinity;
    for (const frame of frames) {
      const delta = Math.abs(frame.timestamp_ms - Number(ball.timestamp_ms));
      if (delta < nearestDelta) { nearest = frame; nearestDelta = delta; }
    }
    if (!nearest || nearestDelta > maxDelta) {
      rejected.push({ timestamp_ms: ball.timestamp_ms, reason: "no_synchronized_pose_sample", nearest_delta_ms: finite(nearestDelta) ? nearestDelta : null });
      continue;
    }
    const wrist = nearest.landmarks?.[wristIndex];
    const visibility = Number(wrist?.visibility ?? 0);
    if (!wrist || !finite(wrist.x) || !finite(wrist.y) || visibility < minimumJointVisibility) {
      rejected.push({ timestamp_ms: ball.timestamp_ms, reason: "dominant_wrist_not_visible" });
      continue;
    }
    const distance = Math.hypot(ball.x - wrist.x, ball.y - wrist.y);
    if (distance > maxDistance) {
      rejected.push({ timestamp_ms: ball.timestamp_ms, reason: "ball_not_near_dominant_hand", distance_image_ratio: Number(distance.toFixed(5)) });
      continue;
    }
    events.push({
      timestamp_seconds: Number((Number(ball.timestamp_ms) / 1000).toFixed(3)),
      timestamp_ms: Number(ball.timestamp_ms),
      distance_image_ratio: Number(distance.toFixed(5)),
      ball_confidence: Number(ball.confidence.toFixed(3)),
      wrist_visibility: Number(visibility.toFixed(3)),
      pose_time_delta_ms: nearestDelta,
      status: "proximity_candidate",
      confirmation: "coach_visual_review_required",
      evidence: ["détection locale sports ball", "poignet dominant visible", "proximité spatiale 2D synchronisée"],
      not_established: ["présence de la raquette", "contact physique balle-raquette", "frappe de tennis"]
    });
  }
  return {
    status: events.length ? "proximity_candidates_available" : "no_proximity_candidate",
    events,
    rejected,
    candidate_count: events.length,
    confirmed_count: 0,
    score_type: "geometric_proximity_not_contact_probability",
    thresholds: { max_timestamp_delta_ms: maxDelta, max_distance_image_ratio: maxDistance, minimum_ball_confidence: minimumBallConfidence, minimum_joint_visibility: minimumJointVisibility },
    limitations: [
      "Le poignet n'est pas la tête de raquette.",
      "La proximité 2D ne prouve pas un contact balle-raquette.",
      "Le modèle détecte une classe générique sports ball, pas spécifiquement une balle de tennis.",
      "Les erreurs de détection et la perspective peuvent créer ou masquer une proximité."
    ]
  };
}
