/**
 * Suivi assisté de la balle et de la tête de raquette.
 *
 * Les points sont annotés par le coach dans les coordonnées normalisées de la vidéo
 * (0..1). Ce module ne prétend pas détecter les objets automatiquement : il aligne
 * les annotations temporelles, mesure leur proximité dans l'image et propose un
 * instant à vérifier. Une proximité 2D n'est jamais une preuve de contact.
 */

const DEFAULTS = Object.freeze({
  maxTimestampDeltaMs: 50,
  proximityThreshold: 0.03,
  minimumVisibility: 0.5,
});

function validObservation(item) {
  return item && Number.isFinite(item.timestamp_ms) && item.timestamp_ms >= 0 &&
    Number.isFinite(item.x) && item.x >= 0 && item.x <= 1 &&
    Number.isFinite(item.y) && item.y >= 0 && item.y <= 1 &&
    Number.isFinite(item.visibility ?? 1) && (item.visibility ?? 1) >= 0 &&
    (item.visibility ?? 1) <= 1;
}

function normalizeTrack(track, name) {
  if (!Array.isArray(track)) throw new TypeError(`${name} doit être une liste de points.`);
  const seen = new Set();
  const result = track.map((point, index) => {
    if (!validObservation(point)) {
      throw new RangeError(`${name}[${index}] contient un point ou un horodatage invalide.`);
    }
    if (seen.has(point.timestamp_ms)) {
      throw new RangeError(`${name} contient deux points au même horodatage.`);
    }
    seen.add(point.timestamp_ms);
    return {
      timestamp_ms: Math.round(point.timestamp_ms),
      x: Number(point.x),
      y: Number(point.y),
      visibility: Number(point.visibility ?? 1),
    };
  });
  return result.sort((a, b) => a.timestamp_ms - b.timestamp_ms);
}

/**
 * Aligne les observations balle/raquette les plus proches dans le temps.
 * Les observations non appariées sont ignorées, jamais interpolées.
 */
export function alignBallRacketObservations(ballTrack, racketTrack, options = {}) {
  const maxDelta = Number(options.maxTimestampDeltaMs ?? DEFAULTS.maxTimestampDeltaMs);
  const minVisibility = Number(options.minimumVisibility ?? DEFAULTS.minimumVisibility);
  if (!Number.isFinite(maxDelta) || maxDelta < 0 || !Number.isFinite(minVisibility) || minVisibility < 0 || minVisibility > 1) {
    throw new RangeError("Paramètres d'alignement invalides.");
  }
  const ball = normalizeTrack(ballTrack, "ballTrack");
  const racket = normalizeTrack(racketTrack, "racketTrack");
  const usedRacket = new Set();
  const pairs = [];

  for (const ballPoint of ball) {
    let bestIndex = -1;
    let bestDelta = Infinity;
    racket.forEach((racketPoint, index) => {
      if (usedRacket.has(index)) return;
      const delta = Math.abs(ballPoint.timestamp_ms - racketPoint.timestamp_ms);
      if (delta <= maxDelta && delta < bestDelta) {
        bestDelta = delta;
        bestIndex = index;
      }
    });
    if (bestIndex < 0) continue;
    usedRacket.add(bestIndex);
    const racketPoint = racket[bestIndex];
    const visible = ballPoint.visibility >= minVisibility && racketPoint.visibility >= minVisibility;
    pairs.push({
      timestamp_ms: Math.round((ballPoint.timestamp_ms + racketPoint.timestamp_ms) / 2),
      ball_timestamp_ms: ballPoint.timestamp_ms,
      racket_timestamp_ms: racketPoint.timestamp_ms,
      delta_ms: bestDelta,
      ball: { x: ballPoint.x, y: ballPoint.y },
      racket_head: { x: racketPoint.x, y: racketPoint.y },
      distance_image_ratio: Number(Math.hypot(ballPoint.x - racketPoint.x, ballPoint.y - racketPoint.y).toFixed(5)),
      visible,
    });
  }
  return pairs.sort((a, b) => a.timestamp_ms - b.timestamp_ms);
}

/**
 * Produit un candidat de proximité, pas un événement de contact confirmé.
 */
export function proposeBallRacketContact(ballTrack, racketTrack, options = {}) {
  const threshold = Number(options.proximityThreshold ?? DEFAULTS.proximityThreshold);
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 0.25) {
    throw new RangeError("Le seuil de proximité doit être compris entre 0 et 0,25.");
  }
  const pairs = alignBallRacketObservations(ballTrack, racketTrack, options);
  const eligible = pairs.filter(pair => pair.visible);
  if (!eligible.length) {
    return {
      status: "not_observable",
      candidate: null,
      aligned_samples: pairs.length,
      eligible_samples: 0,
      explanation: "Aucune paire balle-raquette suffisamment visible et synchronisée.",
      coach_confirmation_required: true,
    };
  }
  const closest = eligible.reduce((best, pair) =>
    !best || pair.distance_image_ratio < best.distance_image_ratio ? pair : best, null);
  const withinThreshold = closest.distance_image_ratio <= threshold;
  return {
    status: withinThreshold ? "proximity_candidate" : "no_proximity_candidate",
    candidate: withinThreshold ? {
      timestamp_ms: closest.timestamp_ms,
      distance_image_ratio: closest.distance_image_ratio,
      ball_timestamp_ms: closest.ball_timestamp_ms,
      racket_timestamp_ms: closest.racket_timestamp_ms,
      temporal_delta_ms: closest.delta_ms,
    } : null,
    closest_observation: closest,
    aligned_samples: pairs.length,
    eligible_samples: eligible.length,
    proximity_threshold_image_ratio: threshold,
    explanation: withinThreshold
      ? "Proximité 2D détectée : vérifier visuellement le contact image par image."
      : "Aucune proximité sous le seuil choisi dans les observations alignées.",
    coach_confirmation_required: true,
    limitations: [
      "Les positions balle et raquette sont des annotations du coach, pas une détection automatique.",
      "La distance est mesurée dans l'image 2D et dépend de la perspective.",
      "Une proximité ne prouve pas un contact physique.",
      "Aucune vitesse réelle, trajectoire 3D ou déformation de balle n'est estimée.",
    ],
  };
}
