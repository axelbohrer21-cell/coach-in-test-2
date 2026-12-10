/**
 * Normalisation compatible avec normalizePose() de la fonction Edge historique.
 * Fonction pure : aucune dépendance Supabase, Deno, réseau ou DOM.
 */
const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const cleanText = (value, max = 700) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '';
const validJpegDataUrl = value =>
  typeof value === 'string' &&
  /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value) &&
  value.length <= 1_200_000 ? value : null;

const ANGLE_KEYS = [
  'left_knee','right_knee','left_elbow','right_elbow','left_hip','right_hip',
  'left_arm_torso','right_arm_torso','leg_spread'
];
const METRIC_KEYS = [
  'shoulder_tilt_deg','pelvis_tilt_deg','shoulder_pelvis_tilt_difference_deg',
  'trunk_lean_from_vertical_deg','left_knee_interior_angle_deg','right_knee_interior_angle_deg',
  'left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','left_elbow_interior_angle_deg',
  'right_elbow_interior_angle_deg','stance_width_to_body_height_ratio','body_center_x','body_center_y'
];

export function normalizeVideoPose(value) {
  if (!value || value.available !== true || !Array.isArray(value.frames)) {
    return {
      available: false,
      reason: cleanText(value?.reason, 300) || 'Aucun repère corporel exploitable n’a été détecté.',
      frames: [],
      summary: { frames_detected: 0, mean_visibility: 0 }
    };
  }

  const frames = value.frames.slice(0, 120).map(frame => {
    const landmarks = Array.isArray(frame?.landmarks)
      ? frame.landmarks.slice(0, 33).map(point => ({
          x: finite(point?.x) ?? 0,
          y: finite(point?.y) ?? 0,
          z: finite(point?.z) ?? 0,
          visibility: Math.max(0, Math.min(1, finite(point?.visibility) ?? 0))
        }))
      : [];
    const angles = {};
    for (const key of ANGLE_KEYS) angles[key] = finite(frame?.joint_angles?.[key]);
    const frameMetrics = {};
    for (const key of METRIC_KEYS) frameMetrics[key] = finite(frame?.frame_metrics?.[key]);
    return {
      timestamp: Math.max(0, finite(frame?.timestamp) ?? 0),
      visibility: Math.max(0, Math.min(1, finite(frame?.visibility) ?? 0)),
      landmarks,
      joint_angles: angles,
      frame_metrics: frameMetrics,
      foot_spacing_image_ratio: finite(frame?.foot_spacing_image_ratio) ?? 0,
      overlay_data_url: validJpegDataUrl(frame?.overlay_data_url)
    };
  }).filter(frame => frame.landmarks.length >= 33);

  frames.sort((a,b) => a.timestamp - b.timestamp);
  const meanVisibility = frames.length
    ? frames.reduce((sum,frame) => sum + frame.visibility,0) / frames.length
    : 0;
  const rootOverlay = validJpegDataUrl(value.overlay_data_url);
  const requestedSamples = Math.max(
    frames.length,
    Math.floor(finite(value.summary?.samples_requested) ?? frames.length)
  );
  const bestFrame = frames.reduce(
    (best,frame) => !best || frame.visibility > best.visibility ? frame : best,
    null
  );

  return {
    available: frames.length > 0,
    model: 'MediaPipe Pose Landmarker Lite · traitement local',
    frames,
    overlay_data_url: rootOverlay || frames
      .filter(frame => Boolean(frame.overlay_data_url))
      .reduce((best,frame) => !best || frame.visibility > best.visibility ? frame.overlay_data_url : best, null),
    summary: {
      frames_detected: frames.length,
      samples_requested: requestedSamples,
      mean_visibility: Number(meanVisibility.toFixed(2)),
      detection_coverage: Number((requestedSamples > 0 ? frames.length / requestedSamples : 0).toFixed(2)),
      analysis_start_seconds: finite(value.summary?.analysis_start_seconds),
      analysis_end_seconds: finite(value.summary?.analysis_end_seconds),
      analysis_duration_seconds: finite(value.summary?.analysis_duration_seconds),
      sample_rate_hz: finite(value.summary?.sample_rate_hz),
      best_frame_timestamp: bestFrame?.timestamp ?? null,
      measurements_note: 'Angles et rapports 2D estimés à partir des repères visibles. Les indicateurs restent dépendants du cadrage et ne sont pas des mesures biomécaniques certifiées.',
      metrics: value.summary?.metrics && typeof value.summary.metrics === 'object' ? value.summary.metrics : {}
    },
    calibration: value.calibration && typeof value.calibration === 'object' ? value.calibration : undefined
  };
}
