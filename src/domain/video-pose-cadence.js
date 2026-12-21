export const POSE_CADENCE_PROFILES = Object.freeze([50, 30, 24]);
export const MAX_POSE_ANALYSIS_SECONDS = 20;
export const MAX_POSE_SAMPLES_AT_TARGET = 1000;

export function getPoseCadencePlan(durationSeconds, targetFps = 50) {
  const duration = Number(durationSeconds);
  const requested = Number(targetFps);
  if (!Number.isFinite(duration) || duration < 1 || duration > MAX_POSE_ANALYSIS_SECONDS) {
    return { valid: false, reason: 'invalid_duration', duration_seconds: Number.isFinite(duration) ? duration : null, target_fps: null, expected_samples: 0 };
  }
  if (!POSE_CADENCE_PROFILES.includes(requested)) {
    return { valid: false, reason: 'unsupported_cadence', duration_seconds: duration, target_fps: null, expected_samples: 0 };
  }
  const expectedSamples = Math.min(MAX_POSE_SAMPLES_AT_TARGET, Math.floor(duration * requested));
  return {
    valid: true,
    reason: null,
    duration_seconds: duration,
    target_fps: requested,
    expected_samples: expectedSamples,
    interval_ms: 1000 / requested,
    sample_timestamps_ms: Array.from({ length: expectedSamples }, (_, index) =>
      Math.round((index + 0.5) * duration * 1000 / expectedSamples)
    )
  };
}

export function selectPoseCadenceProfile({ effectiveFps, queueDepth = 0, currentFps = 50, sustainedWindows = 2 } = {}) {
  const effective = Number(effectiveFps);
  const queue = Number(queueDepth);
  const current = POSE_CADENCE_PROFILES.includes(Number(currentFps)) ? Number(currentFps) : 50;
  if (!Number.isFinite(effective) || effective < 0 || !Number.isFinite(queue) || queue < 0) {
    return { target_fps: current, changed: false, reason: 'insufficient_performance_data' };
  }
  const underBudget = effective < current * 0.85 || queue > 2;
  if (!underBudget || Number(sustainedWindows) < 2) {
    return { target_fps: current, changed: false, reason: underBudget ? 'confirm_with_next_window' : 'within_budget' };
  }
  const next = POSE_CADENCE_PROFILES.find(profile => profile < current) ?? current;
  return { target_fps: next, changed: next !== current, reason: next !== current ? 'device_budget_exceeded' : 'minimum_profile_reached' };
}
