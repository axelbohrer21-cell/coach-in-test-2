const MIN_VISIBILITY = 0.45;
const CORE = [11, 12, 23, 24];
const ARMS = [11, 13, 15, 12, 14, 16];
const LEGS = [23, 25, 27, 24, 26, 28];
const MAX_CONTINUITY_GAP_MS = 150;

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const visibilityOf = point => {
  const value = Number(point?.visibility ?? 0);
  return Number.isFinite(value) ? clamp(value) : 0;
};
const validPoint = point =>
  Number.isFinite(Number(point?.x)) &&
  Number.isFinite(Number(point?.y)) &&
  Number(point.x) >= 0 && Number(point.x) <= 1 &&
  Number(point.y) >= 0 && Number(point.y) <= 1 &&
  visibilityOf(point) >= MIN_VISIBILITY;

function regionScore(landmarks, indices) {
  return indices.reduce((sum, index) => sum + (validPoint(landmarks[index]) ? visibilityOf(landmarks[index]) : 0), 0) / indices.length;
}

export function buildPoseBodyReference(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 33) return null;
  const point = index => validPoint(landmarks[index]) ? landmarks[index] : null;
  const midpoint = (a, b) => a && b
    ? { x: Number(((a.x + b.x) / 2).toFixed(5)), y: Number(((a.y + b.y) / 2).toFixed(5)) }
    : null;
  const shoulderCenter = midpoint(point(11), point(12));
  const pelvisCenter = midpoint(point(23), point(24));
  const visible = landmarks.filter(validPoint);
  const bounds = visible.length ? {
    min_x: Number(Math.min(...visible.map(item => item.x)).toFixed(5)),
    max_x: Number(Math.max(...visible.map(item => item.x)).toFixed(5)),
    min_y: Number(Math.min(...visible.map(item => item.y)).toFixed(5)),
    max_y: Number(Math.max(...visible.map(item => item.y)).toFixed(5))
  } : null;
  return {
    shoulder_center: shoulderCenter,
    pelvis_center: pelvisCenter,
    shoulder_width: point(11) && point(12)
      ? Number(Math.hypot(point(11).x - point(12).x, point(11).y - point(12).y).toFixed(5))
      : null,
    trunk_axis: shoulderCenter && pelvisCenter
      ? { x: Number((pelvisCenter.x - shoulderCenter.x).toFixed(5)), y: Number((pelvisCenter.y - shoulderCenter.y).toFixed(5)) }
      : null,
    bounds,
    source: 'observed_landmarks_only'
  };
}

function smoothObservedLandmarks(current, previous, deltaMs) {
  if (!Array.isArray(current)) return [];
  if (!Array.isArray(previous) || previous.length !== current.length) return current.map(point => ({ ...point }));
  // Adaptive observed-only smoothing: reduce jitter at rest and avoid lag during fast movement.
  const dt = Math.max(0.001, Math.max(0, deltaMs) / 1000);
  return current.map((point, index) => {
    const old = previous[index];
    if (!validPoint(point) || !validPoint(old)) return { ...point };
    const speed = Math.hypot(point.x - old.x, point.y - old.y) / dt;
    // Smooth only small jitter; rapidly moving joints follow the current detector observation.
    const alpha = clamp(0.72 + speed * 0.12, 0.72, 1);
    return {
      ...point,
      x: Number((old.x + alpha * (point.x - old.x)).toFixed(6)),
      y: Number((old.y + alpha * (point.y - old.y)).toFixed(6))
    };
  });
}

/**
 * Evaluates one real pose observation. It never predicts or fills missing landmarks.
 * Reacquisition requires two consecutive usable observations after a loss/reset.
 */
export function updatePoseContinuity(landmarks, previousState = null, timestampMs = 0) {
  const timestamp = Number(timestampMs);
  const validTimestamp = Number.isFinite(timestamp) && timestamp >= 0;
  if (!validTimestamp || !Array.isArray(landmarks) || landmarks.length < 33) {
    return {
      status: 'lost', confidence: 0, landmarks: [], body_reference: null,
      state: { status: 'lost', reacquire_count: 0, timestamp_ms: validTimestamp ? timestamp : null, smoothed_landmarks: null },
      diagnostics: { visible_landmarks: 0, core_visible: 0, torso_score: 0, arms_score: 0, legs_score: 0 }
    };
  }

  const visibleCount = landmarks.filter(validPoint).length;
  const coreVisible = CORE.filter(index => validPoint(landmarks[index])).length;
  const torsoScore = regionScore(landmarks, CORE);
  const armsScore = regionScore(landmarks, ARMS);
  const legsScore = regionScore(landmarks, LEGS);
  const confidence = Number((0.5 * torsoScore + 0.25 * armsScore + 0.25 * legsScore).toFixed(3));
  const observedStatus = visibleCount >= 16 && coreVisible >= 3 && confidence >= 0.62
    ? 'tracked'
    : visibleCount >= 8 && coreVisible >= 2 && confidence >= 0.35
      ? 'uncertain'
      : 'lost';

  if (observedStatus === 'lost') {
    return {
      status: 'lost', confidence, landmarks: landmarks.map(point => ({ ...point })), body_reference: null,
      state: { status: 'lost', reacquire_count: 0, timestamp_ms: timestamp, smoothed_landmarks: null },
      diagnostics: { visible_landmarks: visibleCount, core_visible: coreVisible, torso_score: Number(torsoScore.toFixed(3)), arms_score: Number(armsScore.toFixed(3)), legs_score: Number(legsScore.toFixed(3)) }
    };
  }

  const previousTimestamp = Number(previousState?.timestamp_ms);
  const gap = Number.isFinite(previousTimestamp) ? timestamp - previousTimestamp : Infinity;
  const consecutive = gap > 0 && gap <= MAX_CONTINUITY_GAP_MS;
  const previousStatus = previousState?.status;
  const bodyReference = buildPoseBodyReference(landmarks);
  const anchor = bodyReference?.shoulder_center && bodyReference?.pelvis_center
    ? { x: (bodyReference.shoulder_center.x + bodyReference.pelvis_center.x) / 2, y: (bodyReference.shoulder_center.y + bodyReference.pelvis_center.y) / 2 }
    : null;
  const torsoLength = bodyReference?.trunk_axis
    ? Math.hypot(bodyReference.trunk_axis.x, bodyReference.trunk_axis.y)
    : null;
  const oldAnchor = previousState?.body_anchor;
  const oldTorsoLength = Number(previousState?.torso_length);
  const anchorJump = consecutive && anchor && oldAnchor
    ? Math.hypot(anchor.x - Number(oldAnchor.x), anchor.y - Number(oldAnchor.y))
    : 0;
  const jumpRatio = anchorJump && Number.isFinite(oldTorsoLength) && oldTorsoLength > 0.04
    ? anchorJump / oldTorsoLength
    : 0;
  const scaleRatio = torsoLength && Number.isFinite(oldTorsoLength) && oldTorsoLength > 0.04
    ? torsoLength / oldTorsoLength
    : 1;
  // A one-frame jump larger than 1.4 torso lengths or a drastic torso-scale change
  // is treated as a possible identity/camera discontinuity, not as player motion.
  const continuityBreak = consecutive && Boolean(oldAnchor) &&
    (jumpRatio > 1.4 || scaleRatio < 0.55 || scaleRatio > 1.8);
  const reacquireCount = continuityBreak ? 1 : consecutive && previousStatus === 'uncertain'
    ? Math.max(1, Number(previousState?.reacquire_count) || 1) + 1
    : consecutive && previousStatus === 'tracked' && observedStatus === 'tracked'
      ? 2
      : 1;
  const status = observedStatus === 'tracked' && consecutive && reacquireCount >= 2 ? 'tracked' : 'uncertain';
  const smoothed = status === 'tracked'
    ? smoothObservedLandmarks(landmarks, previousStatus === 'tracked' && !continuityBreak ? previousState?.smoothed_landmarks : null, gap)
    : landmarks.map(point => ({ ...point }));

  return {
    status,
    confidence,
    landmarks: smoothed,
    body_reference: bodyReference,
    state: {
      status, reacquire_count: reacquireCount, timestamp_ms: timestamp,
      smoothed_landmarks: status === 'tracked' ? smoothed : null,
      body_anchor: anchor, torso_length: torsoLength
    },
    diagnostics: {
      visible_landmarks: visibleCount, core_visible: coreVisible,
      torso_score: Number(torsoScore.toFixed(3)), arms_score: Number(armsScore.toFixed(3)),
      legs_score: Number(legsScore.toFixed(3)), consecutive_gap_ms: Number.isFinite(gap) ? gap : null,
      anchor_jump_ratio: Number(jumpRatio.toFixed(3)), torso_scale_ratio: Number(scaleRatio.toFixed(3)),
      continuity_break: continuityBreak
    }
  };
}
