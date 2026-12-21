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


const frameTimestamp = (frame, fallback) => {
  const ms = Number(frame?.timestamp_ms);
  if (Number.isFinite(ms) && ms >= 0) return Math.round(ms);
  const seconds = Number(frame?.timestamp);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : fallback;
};

const TEMPLATE_DEFAULTS = Object.freeze({
  ball: { radius: 4, searchRadius: 48, minCorrelation: 0.62, updateCorrelation: 0.82, maxStep: 72 },
  racket_head: { radius: 8, searchRadius: 48, minCorrelation: 0.58, updateCorrelation: 0.8, maxStep: 84 },
  racket_handle: { radius: 6, searchRadius: 48, minCorrelation: 0.58, updateCorrelation: 0.8, maxStep: 84 },
});

function imageFrame(frame) {
  const width = Number(frame?.width), height = Number(frame?.height);
  const data = frame?.data ?? frame?.imageData?.data;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16 ||
      !data || data.length !== width * height * 4) return null;
  return { width, height, data };
}

function grayAt(image, x, y) {
  const index = (y * image.width + x) * 4;
  return image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114;
}

function readPatch(image, centerX, centerY, radius) {
  const size = radius * 2 + 1;
  if (centerX - radius < 0 || centerY - radius < 0 ||
      centerX + radius >= image.width || centerY + radius >= image.height) return null;
  const values = new Float32Array(size * size);
  let sum = 0, index = 0;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const value = grayAt(image, centerX + dx, centerY + dy);
      values[index++] = value;
      sum += value;
    }
  }
  const mean = sum / values.length;
  let variance = 0;
  for (let i = 0; i < values.length; i += 1) {
    values[i] -= mean;
    variance += values[i] * values[i];
  }
  if (variance < 1) return null;
  return { values, variance, radius, size };
}

function patchCorrelation(image, x, y, template) {
  const candidate = readPatch(image, x, y, template.radius);
  if (!candidate) return -1;
  let dot = 0;
  for (let i = 0; i < template.values.length; i += 1) dot += template.values[i] * candidate.values[i];
  return dot / Math.sqrt(template.variance * candidate.variance);
}

/**
 * Suit localement un objet à partir d'un point initial choisi par le coach.
 * Le calcul est entièrement dans le navigateur. Ce n'est pas une détection initiale
 * automatique : la première position doit être désignée et vérifiée par le coach.
 */
export function trackSeededVideoObject(frames, seed, {
  objectType = "ball",
  seedFrameIndex = 0,
  searchRadius,
  minCorrelation,
  updateTemplate = true,
} = {}) {
  const defaults = TEMPLATE_DEFAULTS[objectType];
  if (!defaults) throw new RangeError("Type d'objet non pris en charge.");
  if (!Array.isArray(frames) || !frames.length) return {
    status: "insufficient_data", object_type: objectType, observations: [],
    explanation: "Aucune image exploitable n'a été fournie."
  };
  const index = Number(seedFrameIndex);
  if (!Number.isInteger(index) || index < 0 || index >= frames.length) throw new RangeError("Image initiale invalide.");
  const images = frames.map(imageFrame);
  if (images.some(image => !image)) return {
    status: "invalid_frames", object_type: objectType, observations: [],
    explanation: "Chaque image doit fournir largeur, hauteur et pixels RGBA."
  };
  const first = images[index], x = Math.round(Number(seed?.x) * first.width), y = Math.round(Number(seed?.y) * first.height);
  if (!Number.isFinite(Number(seed?.x)) || !Number.isFinite(Number(seed?.y)) ||
      Number(seed.x) < 0 || Number(seed.x) > 1 || Number(seed.y) < 0 || Number(seed.y) > 1) {
    throw new RangeError("Le point initial doit être normalisé entre 0 et 1.");
  }
  const radius = defaults.radius;
  let template = readPatch(first, x, y, radius);
  if (!template) return {
    status: "seed_not_observable", object_type: objectType, observations: [],
    explanation: "La zone initiale est trop uniforme ou trop proche du bord pour être suivie."
  };
  const range = Math.max(8, Math.min(128, Math.round(Number(searchRadius ?? defaults.searchRadius))));
  const threshold = Math.max(0.3, Math.min(0.98, Number(minCorrelation ?? defaults.minCorrelation)));
  const observations = [{
    timestamp_ms: frameTimestamp(frames[index], index),
    x: Number((x / first.width).toFixed(5)), y: Number((y / first.height).toFixed(5)),
    confidence: 1, status: "coach_seeded", source: "coach_seed"
  }];
  let previousX = x, previousY = y, lostCount = 0;
  for (let frameIndex = index + 1; frameIndex < images.length; frameIndex += 1) {
    const timestamp = frameTimestamp(frames[frameIndex], frameIndex);
    // Fail closed: once the template loses the object, require a new coach seed.
    if (lostCount > 0) {
      observations.push({ timestamp_ms: timestamp, x: null, y: null, confidence: 0, status: "not_observable", reason: "tracking_stopped_after_loss" });
      continue;
    }
    const image = images[frameIndex];
    if (image.width !== first.width || image.height !== first.height) {
      observations.push({ timestamp_ms: timestamp, x: null, y: null, confidence: 0, status: "frame_dimensions_changed" });
      lostCount += 1;
      continue;
    }
    let best = { score: -1, x: previousX, y: previousY };
    const minX = Math.max(radius, previousX - range), maxX = Math.min(image.width - radius - 1, previousX + range);
    const minY = Math.max(radius, previousY - range), maxY = Math.min(image.height - radius - 1, previousY + range);
    for (let cy = minY; cy <= maxY; cy += 4) {
      for (let cx = minX; cx <= maxX; cx += 4) {
        const score = patchCorrelation(image, cx, cy, template);
        if (score > best.score) best = { score, x: cx, y: cy };
      }
    }
    // Affine la position au pixel près autour du meilleur candidat grossier.
    const coarse = best;
    for (let cy = Math.max(radius, coarse.y - 3); cy <= Math.min(image.height - radius - 1, coarse.y + 3); cy += 1) {
      for (let cx = Math.max(radius, coarse.x - 3); cx <= Math.min(image.width - radius - 1, coarse.x + 3); cx += 1) {
        const score = patchCorrelation(image, cx, cy, template);
        if (score > best.score) best = { score, x: cx, y: cy };
      }
    }
    const step = Math.hypot(best.x - previousX, best.y - previousY);
    const valid = best.score >= threshold && step <= defaults.maxStep;
    if (!valid) {
      observations.push({ timestamp_ms: timestamp, x: null, y: null, confidence: Number(Math.max(0, best.score).toFixed(3)), status: "not_observable" });
      lostCount += 1;
      continue;
    }
    lostCount = 0;
    previousX = best.x; previousY = best.y;
    observations.push({
      timestamp_ms: timestamp,
      x: Number((best.x / image.width).toFixed(5)),
      y: Number((best.y / image.height).toFixed(5)),
      confidence: Number(Math.max(0, Math.min(1, best.score)).toFixed(3)),
      status: "tracked", source: "local_template_matching"
    });
    if (updateTemplate && best.score >= defaults.updateCorrelation) {
      const next = readPatch(image, best.x, best.y, radius);
      if (next) template = next;
    }
  }
  const tracked = observations.filter(item => item.status === "tracked").length;
  return {
    status: tracked ? "tracked_with_gaps" : "seed_only",
    object_type: objectType,
    observations,
    tracked_frames: tracked,
    total_following_frames: Math.max(0, frames.length - index - 1),
    method: "local_grayscale_normalized_cross_correlation",
    coach_seed_required: true,
    coach_confirmation_required: true,
    limitations: [
      "Le coach doit sélectionner et vérifier le point initial.",
      "Le suivi par patch peut dériver en cas d'occlusion, de flou, de changement d'échelle ou de forte variation d'éclairage.",
      "Un suivi de tête de raquette ne représente pas la face complète ni son orientation 3D.",
      "La proximité balle-raquette en 2D ne prouve pas un contact physique."
    ]
  };
}

export function trackSeededTennisObjects(frames, seeds, options = {}) {
  const result = {};
  for (const objectType of ["ball", "racket_head", "racket_handle"]) {
    const seed = seeds?.[objectType];
    result[objectType] = seed
      ? trackSeededVideoObject(frames, seed, { ...options, objectType, seedFrameIndex: seed.frame_index ?? options.seedFrameIndex ?? 0 })
      : { status: "seed_required", object_type: objectType, observations: [], coach_seed_required: true };
  }
  return result;
}


/**
 * Relie les détections locales "sports ball" d'un modèle COCO en une trajectoire
 * prudente. Aucune position n'est interpolée lorsqu'une image ne contient pas de candidat.
 */
export function trackDetectedObjectCandidates(frameCandidates, {
  objectType = "ball",
  maxDistanceRatio = 0.28,
  minimumConfidence = 0.25,
} = {}) {
  if (!Array.isArray(frameCandidates)) throw new TypeError("Les candidats doivent être une liste d'images.");
  const maxDistance = Number(maxDistanceRatio), minConfidence = Number(minimumConfidence);
  if (!Number.isFinite(maxDistance) || maxDistance <= 0 || maxDistance > 1 ||
      !Number.isFinite(minConfidence) || minConfidence < 0 || minConfidence > 1) {
    throw new RangeError("Paramètres de suivi des détections invalides.");
  }
  const frames = frameCandidates.map((frame, index) => {
    const timestamp = Number(frame?.timestamp_ms);
    const detections = (Array.isArray(frame?.detections) ? frame.detections : [])
      .filter(item => Number.isFinite(item?.x) && item.x >= 0 && item.x <= 1 &&
        Number.isFinite(item?.y) && item.y >= 0 && item.y <= 1 &&
        Number.isFinite(item?.confidence) && item.confidence >= minConfidence && item.confidence <= 1)
      .map(item => ({ x: item.x, y: item.y, confidence: item.confidence, bbox: item.bbox ?? null }));
    return { timestamp_ms: Number.isFinite(timestamp) && timestamp >= 0 ? Math.round(timestamp) : index, detections };
  }).sort((a, b) => a.timestamp_ms - b.timestamp_ms);
  const firstIndex = frames.findIndex(frame => frame.detections.length);
  if (firstIndex < 0) return {
    status: "not_detected", object_type: objectType, observations: [], tracked_frames: 0,
    method: "mediapipe_local_object_detector", coach_confirmation_required: true,
    explanation: "Aucun objet de la classe recherchée n'a été détecté avec le seuil de confiance demandé."
  };
  let previous = frames[firstIndex].detections.slice().sort((a, b) => b.confidence - a.confidence)[0];
  const observations = [{
    timestamp_ms: frames[firstIndex].timestamp_ms, x: previous.x, y: previous.y,
    confidence: previous.confidence, status: "detected", source: "local_object_detector", bbox: previous.bbox
  }];
  for (let index = firstIndex + 1; index < frames.length; index += 1) {
    const candidates = frames[index].detections.map(item => ({
      ...item, distance: Math.hypot(item.x - previous.x, item.y - previous.y)
    })).filter(item => item.distance <= maxDistance);
    candidates.sort((a, b) => (b.confidence - b.distance * 0.35) - (a.confidence - a.distance * 0.35));
    const selected = candidates[0];
    if (!selected) {
      observations.push({ timestamp_ms: frames[index].timestamp_ms, x: null, y: null, confidence: 0, status: "not_observable" });
      continue;
    }
    previous = selected;
    observations.push({
      timestamp_ms: frames[index].timestamp_ms, x: selected.x, y: selected.y,
      confidence: selected.confidence, status: "detected", source: "local_object_detector", bbox: selected.bbox
    });
  }
  const tracked = observations.filter(item => item.status === "detected").length;
  return {
    status: tracked > 1 ? "detected_with_gaps" : "single_detection",
    object_type: objectType, observations, tracked_frames: tracked,
    total_frames: frames.length, method: "mediapipe_local_object_detector_coco",
    model_class: "sports ball", automatic_initialization: true, coach_confirmation_required: true,
    limitations: [
      "Le modèle COCO identifie une classe générique sports ball, pas spécifiquement une balle de tennis.",
      "Une balle petite, rapide, floue, masquée ou éloignée peut ne pas être détectée.",
      "Les positions sont des centres de boîtes 2D et ne décrivent ni profondeur ni vitesse réelle.",
      "Les lacunes ne sont pas interpolées ; les trajectoires et contacts restent à confirmer par le coach."
    ]
  };
}


/**
 * Calcule l'axe projeté de la raquette à partir de deux points suivis séparément
 * (tête et manche). Il s'agit d'une orientation 2D dans l'image, pas d'un tamis 3D.
 */
export function combineRacketPointTracks(headTrack, handleTrack, { maxTimestampDeltaMs = 80 } = {}) {
  const maxDelta = Number(maxTimestampDeltaMs);
  if (!Number.isFinite(maxDelta) || maxDelta < 0 || maxDelta > 500) throw new RangeError("Tolérance temporelle d'axe invalide.");
  const heads = (headTrack?.observations || []).filter(item => Number.isFinite(item.timestamp_ms) && Number.isFinite(item.x) && Number.isFinite(item.y));
  const handles = (handleTrack?.observations || []).filter(item => Number.isFinite(item.timestamp_ms) && Number.isFinite(item.x) && Number.isFinite(item.y));
  const used = new Set(), observations = [];
  for (const head of heads) {
    let bestIndex = -1, bestDelta = Infinity;
    handles.forEach((handle, index) => {
      if (used.has(index)) return;
      const delta = Math.abs(head.timestamp_ms - handle.timestamp_ms);
      if (delta <= maxDelta && delta < bestDelta) { bestIndex = index; bestDelta = delta; }
    });
    if (bestIndex < 0) continue;
    used.add(bestIndex);
    const handle = handles[bestIndex], dx = head.x - handle.x, dy = head.y - handle.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.005) continue;
    observations.push({
      timestamp_ms: Math.round((head.timestamp_ms + handle.timestamp_ms) / 2),
      angle_2d_deg: Number((Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2)),
      length_image_ratio: Number(length.toFixed(5)),
      head: { x: head.x, y: head.y },
      handle: { x: handle.x, y: handle.y },
      confidence: Number(Math.min(head.confidence ?? 1, handle.confidence ?? 1).toFixed(3)),
      status: "tracked",
      source: "two_coach_seeded_points",
      temporal_delta_ms: bestDelta
    });
  }
  return {
    status: observations.length > 1 ? "tracked_with_gaps" : observations.length ? "single_axis_observation" : "not_observable",
    object_type: "racket_axis",
    observations,
    tracked_frames: observations.length,
    method: "two_coach_seeded_points_2d",
    coach_seed_required: true,
    coach_confirmation_required: true,
    limitations: [
      "Deux points doivent être sélectionnés par le coach : tête et manche.",
      "L'axe est une projection 2D ; il ne décrit pas l'orientation 3D du tamis.",
      "Les points suivis peuvent dériver ou être occultés ; les images non appariées sont ignorées."
    ]
  };
}

/**
 * Évalue une proximité balle-tête de raquette uniquement lorsque les deux
 * extrémités de l'axe (tête et manche) sont suivies et synchronisées.
 * Le point tête est utilisé pour la distance ; le manche sert de contrôle
 * indépendant de cohérence de l'objet raquette. Aucun contact n'est confirmé.
 */
export function proposeBallRacketHeadProximity(ballTrack, headTrack, handleTrack, {
  maxTimestampDeltaMs = 50,
  maxHeadHandleDeltaMs = 80,
  maxHeadHandleDistanceRatio = 0.35,
  proximityThreshold = 0.03,
  minimumConfidence = 0.55
} = {}) {
  const numeric = [maxTimestampDeltaMs, maxHeadHandleDeltaMs, maxHeadHandleDistanceRatio, proximityThreshold, minimumConfidence].map(Number);
  const [maxDelta, axisDelta, maxAxisLength, threshold, minConfidence] = numeric;
  if (numeric.some(value => !Number.isFinite(value)) || maxDelta < 0 || axisDelta < 0 ||
      maxAxisLength <= 0 || maxAxisLength > 1 || threshold <= 0 || threshold > 0.25 ||
      minConfidence < 0 || minConfidence > 1) {
    throw new RangeError("Paramètres de proximité balle-raquette invalides.");
  }
  const trackedOnly = track => ({
    observations: (track?.observations || []).filter(item =>
      item?.status === "tracked" && Number.isFinite(item.timestamp_ms) &&
      Number.isFinite(item.x) && Number.isFinite(item.y) &&
      Number(item.confidence ?? 1) >= minConfidence)
  });
  const heads = trackedOnly(headTrack).observations;
  const handles = trackedOnly(handleTrack).observations;
  const balls = (ballTrack?.observations || []).filter(item =>
    (item?.status === "detected" || item?.status === "tracked") && Number.isFinite(item.timestamp_ms) &&
    Number.isFinite(item.x) && Number.isFinite(item.y) &&
    Number(item.confidence) >= minConfidence);
  const axisPairs = [];
  const usedHandles = new Set();
  for (const head of heads) {
    let bestIndex = -1, bestDelta = Infinity;
    handles.forEach((handle, index) => {
      if (usedHandles.has(index)) return;
      const delta = Math.abs(head.timestamp_ms - handle.timestamp_ms);
      if (delta <= axisDelta && delta < bestDelta) { bestIndex = index; bestDelta = delta; }
    });
    if (bestIndex < 0) continue;
    const handle = handles[bestIndex];
    const axisLength = Math.hypot(head.x - handle.x, head.y - handle.y);
    if (axisLength <= 0.005 || axisLength > maxAxisLength) continue;
    usedHandles.add(bestIndex);
    axisPairs.push({ head, handle, timestamp_ms: Math.round((head.timestamp_ms + handle.timestamp_ms) / 2), axis_length_image_ratio: Number(axisLength.toFixed(5)), axis_delta_ms: bestDelta });
  }
  const candidates = [];
  for (const axis of axisPairs) {
    let best = null, bestDelta = Infinity;
    for (const ball of balls) {
      const delta = Math.abs(ball.timestamp_ms - axis.timestamp_ms);
      if (delta <= maxDelta && delta < bestDelta) { best = ball; bestDelta = delta; }
    }
    if (!best) continue;
    const distance = Math.hypot(best.x - axis.head.x, best.y - axis.head.y);
    if (distance > threshold) continue;
    candidates.push({
      timestamp_ms: Math.round((best.timestamp_ms + axis.timestamp_ms) / 2),
      ball_timestamp_ms: best.timestamp_ms,
      racket_axis_timestamp_ms: axis.timestamp_ms,
      temporal_delta_ms: bestDelta,
      head_handle_delta_ms: axis.axis_delta_ms,
      distance_image_ratio: Number(distance.toFixed(5)),
      axis_length_image_ratio: axis.axis_length_image_ratio,
      ball_confidence: Number(best.confidence.toFixed(3)),
      head_confidence: Number((axis.head.confidence ?? 1).toFixed(3)),
      handle_confidence: Number((axis.handle.confidence ?? 1).toFixed(3)),
      status: "proximity_candidate",
      confirmation: "coach_visual_review_required"
    });
  }
  candidates.sort((a, b) => a.timestamp_ms - b.timestamp_ms);
  return {
    status: candidates.length ? "proximity_candidates_available" : "not_observable",
    events: candidates,
    candidate_count: candidates.length,
    confirmed_count: 0,
    evidence: { ball_observations: balls.length, tracked_head_observations: heads.length, tracked_handle_observations: handles.length, synchronized_axis_pairs: axisPairs.length },
    thresholds: { max_timestamp_delta_ms: maxDelta, max_head_handle_delta_ms: axisDelta, max_head_handle_distance_ratio: maxAxisLength, proximity_threshold_image_ratio: threshold, minimum_confidence: minConfidence },
    limitations: [
      "La tête et le manche doivent être suivis séparément ; les positions initiales doivent être vérifiées par le coach.",
      "La tête est représentée par un point, pas par toute la surface du tamis.",
      "La distance est une mesure 2D dépendante de la perspective.",
      "Une proximité ne prouve pas un contact physique balle-raquette."
    ]
  };
}


/**
 * Suit un objet à partir d'une annotation coach dans les deux directions temporelles.
 * Les lacunes restent explicites et aucune position n'est interpolée.
 */
export function trackSeededVideoObjectBidirectional(frames, seed, options = {}) {
  if (!Array.isArray(frames) || !frames.length) return trackSeededVideoObject(frames, seed, options);
  const seedFrameIndex = Number(options.seedFrameIndex ?? 0);
  if (!Number.isInteger(seedFrameIndex) || seedFrameIndex < 0 || seedFrameIndex >= frames.length) {
    throw new RangeError("Image initiale invalide.");
  }
  const forward = trackSeededVideoObject(frames, seed, { ...options, seedFrameIndex });
  const backwardFrames = frames.slice(0, seedFrameIndex + 1).reverse();
  const backward = trackSeededVideoObject(backwardFrames, seed, { ...options, seedFrameIndex: 0 });
  if (forward.status === "seed_not_observable" || backward.status === "seed_not_observable") {
    return forward.status === "seed_not_observable" ? forward : backward;
  }
  const observations = [...backward.observations.slice(1), ...forward.observations]
    .sort((a, b) => a.timestamp_ms - b.timestamp_ms);
  const tracked = observations.filter(item => item.status === "tracked").length;
  return {
    ...forward,
    observations,
    tracked_frames: tracked,
    total_following_frames: Math.max(0, frames.length - 1),
    status: tracked ? "tracked_with_gaps" : "seed_only",
    tracking_directions: ["backward", "forward"],
    seed_frame_index: seedFrameIndex,
  };
}
