import { mergeVideoAnalysisReport } from "../_shared/video-analysis-preservation.js";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";

const ALLOWED_ORIGINS = new Set([
  "https://coach-in-test-2.vercel.app",
  "https://coach-in-test-2-coaching-axel1.vercel.app",
  "https://coach-in-test-2-git-main-coaching-axel1.vercel.app",
]);

function corsHeadersForOrigin(origin: string | null) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  // Preserve the Vercel branch-preview origins used by Coach In QA without allowing arbitrary sites.
  const isAllowedOrigin = Boolean(origin && (
    ALLOWED_ORIGINS.has(origin) ||
    /^https:\/\/coach-[a-z0-9-]+-coaching-axel1\.vercel\.app$/.test(origin)
  ));
  if (origin && isAllowedOrigin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
const json = (body: unknown, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeadersForOrigin(origin), "Content-Type": "application/json" } });

const cleanText = (value: unknown, max = 700): string =>
  typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max) : "";
const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function normalizePose(value: any) {
  if (!value || value.available !== true || !Array.isArray(value.frames)) {
    return { available: false, reason: cleanText(value?.reason, 300) || "Aucun repère corporel exploitable n’a été détecté.", frames: [], summary: { frames_detected: 0, mean_visibility: 0 } };
  }
  const frames = value.frames.slice(0, 120).map((frame: any) => {
    const landmarks = Array.isArray(frame?.landmarks) ? frame.landmarks.slice(0, 33).map((point: any) => ({
      x: finite(point?.x) ?? 0,
      y: finite(point?.y) ?? 0,
      z: finite(point?.z) ?? 0,
      visibility: Math.max(0, Math.min(1, finite(point?.visibility) ?? 0)),
    })) : [];
    const angles: Record<string, number | null> = {};
    for (const key of ["left_knee","right_knee","left_elbow","right_elbow","left_hip","right_hip","left_arm_torso","right_arm_torso","leg_spread"]) {
      angles[key] = finite(frame?.joint_angles?.[key]);
    }
    const overlay = typeof frame?.overlay_data_url === "string" &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(frame.overlay_data_url) &&
      frame.overlay_data_url.length <= 1_200_000 ? frame.overlay_data_url : null;
    const metricKeys = ["shoulder_tilt_deg","pelvis_tilt_deg","shoulder_pelvis_tilt_difference_deg","trunk_lean_from_vertical_deg","left_knee_interior_angle_deg","right_knee_interior_angle_deg","left_knee_flexion_proxy_deg","right_knee_flexion_proxy_deg","left_elbow_interior_angle_deg","right_elbow_interior_angle_deg","left_elbow_height_relative_to_shoulder_ratio","right_elbow_height_relative_to_shoulder_ratio","stance_width_to_body_height_ratio","body_center_x","body_center_y"];
    const frameMetrics: Record<string, number | null> = {};
    for (const key of metricKeys) frameMetrics[key] = finite(frame?.frame_metrics?.[key]);
    return {
      timestamp: Math.max(0, finite(frame?.timestamp) ?? 0),
      visibility: Math.max(0, Math.min(1, finite(frame?.visibility) ?? 0)),
      landmarks,
      joint_angles: angles,
      frame_metrics: frameMetrics,
      foot_spacing_image_ratio: finite(frame?.foot_spacing_image_ratio) ?? 0,
      overlay_data_url: overlay,
    };
  }).filter((frame: any) => frame.landmarks.length >= 33);
  frames.sort((a: any, b: any) => a.timestamp - b.timestamp);
  const meanVisibility = frames.length ? frames.reduce((sum: number, frame: any) => sum + frame.visibility, 0) / frames.length : 0;
  const rootOverlay = typeof value.overlay_data_url === "string" &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value.overlay_data_url) &&
    value.overlay_data_url.length <= 1_200_000 ? value.overlay_data_url : null;
  return {
    available: frames.length > 0,
    model: "MediaPipe Pose Landmarker Lite · traitement local",
    frames,
    overlay_data_url: rootOverlay || frames.filter((frame: any) => Boolean(frame.overlay_data_url)).reduce((best: any, frame: any) => !best || frame.visibility > best.visibility ? frame.overlay_data_url : best, null),
    summary: {
      frames_detected: frames.length,
      samples_requested: Math.max(frames.length, Math.floor(finite(value.summary?.samples_requested) ?? frames.length)),
      mean_visibility: Number(meanVisibility.toFixed(2)),
      detection_coverage: Number((Math.max(frames.length, Math.floor(finite(value.summary?.samples_requested) ?? frames.length)) > 0
        ? frames.length / Math.max(frames.length, Math.floor(finite(value.summary?.samples_requested) ?? frames.length))
        : 0).toFixed(2)),
      analysis_start_seconds: finite(value.summary?.analysis_start_seconds),
      analysis_end_seconds: finite(value.summary?.analysis_end_seconds),
      analysis_duration_seconds: finite(value.summary?.analysis_duration_seconds),
      sample_rate_hz: finite(value.summary?.sample_rate_hz),
      best_frame_timestamp: frames.reduce((best: any, frame: any) => !best || frame.visibility > best.visibility ? frame : best, null)?.timestamp ?? null,
      measurements_note: "Angles et rapports 2D estimés à partir des repères visibles. Les indicateurs restent dépendants du cadrage et ne sont pas des mesures biomécaniques certifiées.",
      metrics: value.summary?.metrics && typeof value.summary.metrics === "object" ? value.summary.metrics : {},
    },
    calibration: value.calibration && typeof value.calibration === "object" ? value.calibration : undefined,
  };
}

function angleStats(frames: any[], key: string) {
  const values = frames.map(frame => frame.joint_angles?.[key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!values.length) return null;
  return { mean: values.reduce((sum, value) => sum + value, 0) / values.length, min: Math.min(...values), max: Math.max(...values), count: values.length };
}
function formatAngle(value: number | null) { return value === null ? "non mesurable" : Math.round(value) + "°"; }


function normalizeTargetedEvidence(value: any) {
  if (!value || typeof value !== "object") return null;
  const phaseSource = value.phases && typeof value.phases === "object" ? value.phases : {};
  const phases = Array.isArray(phaseSource.phases) ? phaseSource.phases.slice(0, 5).map((phase: any) => ({
    id: cleanText(phase?.id, 60),
    label: cleanText(phase?.label, 100),
    start_seconds: finite(phase?.start_seconds),
    end_seconds: finite(phase?.end_seconds),
    confidence: ["faible", "moyenne", "élevée"].includes(phase?.confidence) ? phase.confidence : "faible",
    basis: cleanText(phase?.basis, 300),
  })) : [];
  const indicators = Array.isArray(value.indicators) ? value.indicators.slice(0, 20).map((item: any) => ({
    indicator: cleanText(item?.indicator, 120),
    status: item?.status === "measured_context_only" ? "measured_context_only" : "coach_visual_review_required",
    measurements: Array.isArray(item?.measurements) ? item.measurements.slice(0, 8).map((measurement: any) => ({
      key: cleanText(measurement?.key, 80),
      label: cleanText(measurement?.label, 120),
      mean: finite(measurement?.mean),
      total: finite(measurement?.total),
      min: finite(measurement?.min),
      max: finite(measurement?.max),
      valid_samples: Math.max(0, Math.min(120, Math.floor(finite(measurement?.valid_samples) ?? 0))),
    })).filter((measurement: any) => measurement.key && measurement.label) : [],
    phase_evidence: Array.isArray(item?.phase_evidence) ? item.phase_evidence.slice(0, 5).map((phase: any) => ({
      phase_id: cleanText(phase?.phase_id, 60),
      phase_label: cleanText(phase?.phase_label, 100),
      start_seconds: finite(phase?.start_seconds),
      end_seconds: finite(phase?.end_seconds),
      measurements: Array.isArray(phase?.measurements) ? phase.measurements.slice(0, 8).map((measurement: any) => ({
        key: cleanText(measurement?.key, 80),
        label: cleanText(measurement?.label, 120),
        mean: finite(measurement?.mean),
        min: finite(measurement?.min),
        max: finite(measurement?.max),
        valid_samples: Math.max(0, Math.min(120, Math.floor(finite(measurement?.valid_samples) ?? 0))),
      })).filter((measurement: any) => measurement.key && measurement.label) : [],
    })).filter((phase: any) => phase.phase_id && phase.phase_label) : [],
    note: cleanText(item?.note, 400),
    measurement_summary: cleanText(item?.measurement_summary, 700),
    improvement_focus: cleanText(item?.improvement_focus, 900),
    interpretation: cleanText(item?.interpretation, 500),
  })).filter((item: any) => item.indicator) : [];
  const targetedKeyframes = Array.isArray(value.targeted_keyframes) ? value.targeted_keyframes.slice(0, 3).map((frame: any, index: number) => ({
    frame_id: cleanText(frame?.frame_id, 40) || "targeted-" + (index + 1),
    timestamp_seconds: finite(frame?.timestamp_seconds),
    visibility: finite(frame?.visibility),
    criterion_labels: Array.isArray(frame?.criterion_labels) ? frame.criterion_labels.slice(0, 20).map((item: any) => cleanText(item, 120)).filter(Boolean) : [],
    selection_basis: cleanText(frame?.selection_basis, 100) || "relevant_landmark_visibility_for_coach_review",
    criterion_measurements: Object.fromEntries(Object.entries(frame?.criterion_measurements || {}).slice(0, 20).map(([criterion, values]: [string, any]) => [cleanText(criterion, 120), Object.fromEntries(Object.entries(values && typeof values === "object" ? values : {}).slice(0, 24).map(([key, val]: [string, any]) => [cleanText(key, 80), finite(val)]).filter(([key, val]) => key && val !== null))]).filter(([criterion, values]) => criterion && Object.keys(values).length)),
    criterion_observations: Array.isArray(frame?.criterion_observations) ? frame.criterion_observations.slice(0, 20).map((item: any) => ({
      criterion: cleanText(item?.criterion, 120),
      status: item?.status === "descriptive_2d" ? "descriptive_2d" : "not_observable",
      observation: cleanText(item?.observation, 500),
      technical_note: cleanText(item?.technical_note, 700),
    })).filter((item: any) => item.criterion && item.observation) : [],
    joint_angles_2d: Object.fromEntries(Object.entries(frame?.joint_angles_2d || {}).slice(0, 16).map(([key, val]: [string, any]) => [cleanText(key, 60), finite(val)]).filter(([key, val]) => key && val !== null)),
    frame_metrics_2d: Object.fromEntries(Object.entries(frame?.frame_metrics_2d || {}).slice(0, 24).map(([key, val]: [string, any]) => [cleanText(key, 80), finite(val)]).filter(([key, val]) => key && val !== null)),
    overlay_available: frame?.overlay_available === true,
    evidence_status: "2d_pose_annotation_for_coach_review",
    limitations: ["Repères 2D issus de la pose estimée.", "Contact balle-raquette non validé.", "Perspective et occultations susceptibles de modifier les angles apparents."],
  })).filter((frame: any) => frame.timestamp_seconds !== null && frame.timestamp_seconds >= 0) : [];
  const keyframeSelection = value.keyframe_selection && typeof value.keyframe_selection === "object" ? {
    method: cleanText(value.keyframe_selection.method, 100),
    requested_indicators: Array.isArray(value.keyframe_selection.requested_indicators) ? value.keyframe_selection.requested_indicators.slice(0, 20).map((item: any) => cleanText(item, 120)).filter(Boolean) : [],
    selected_count: targetedKeyframes.length,
    maximum_count: 3,
    coach_validation_required: true,
    no_measurable_criterion_fallback: value.keyframe_selection.no_measurable_criterion_fallback === true,
  } : null;
  const normalizeObjectTrack = (track: any, objectType: string) => {
    if (!track || typeof track !== "object") return null;
    const observations = Array.isArray(track.observations) ? track.observations.slice(0, 120).map((item: any) => {
      const x = finite(item?.x), y = finite(item?.y), timestamp = finite(item?.timestamp_ms);
      const valid = x !== null && y !== null && x >= 0 && x <= 1 && y >= 0 && y <= 1;
      const bbox = item?.bbox && typeof item.bbox === "object" ? {
        x: finite(item.bbox.x), y: finite(item.bbox.y), width: finite(item.bbox.width), height: finite(item.bbox.height)
      } : null;
      return {
        timestamp_ms: Math.max(0, Math.round(timestamp ?? 0)),
        x: valid ? x : null, y: valid ? y : null,
        confidence: Math.max(0, Math.min(1, finite(item?.confidence) ?? 0)),
        status: ["detected", "tracked", "coach_seeded", "not_observable", "frame_dimensions_changed"].includes(item?.status) ? item.status : "not_observable",
        source: cleanText(item?.source, 50) || "local_tracking",
        bbox,
        angle_2d_deg: finite(item?.angle_2d_deg),
        length_image_ratio: finite(item?.length_image_ratio),
        head: item?.head && typeof item.head === "object" ? { x: finite(item.head.x), y: finite(item.head.y) } : null,
        handle: item?.handle && typeof item.handle === "object" ? { x: finite(item.handle.x), y: finite(item.handle.y) } : null,
      };
    }) : [];
    return {
      status: cleanText(track.status, 50) || "not_available",
      object_type: objectType,
      tracked_frames: Math.max(0, Math.min(120, Math.floor(finite(track.tracked_frames) ?? 0))),
      method: cleanText(track.method, 100),
      model_class: cleanText(track.model_class, 80),
      explanation: cleanText(track.explanation, 500),
      automatic_initialization: track.automatic_initialization === true,
      coach_seed_required: track.coach_seed_required === true,
      coach_confirmation_required: true,
      observations,
      limitations: Array.isArray(track.limitations) ? track.limitations.slice(0, 8).map((item: any) => cleanText(item, 240)).filter(Boolean) : [],
    };
  };
  const objectTrackingSource = value.object_tracking && typeof value.object_tracking === "object" ? value.object_tracking : {};
  const objectTracking = {
    ball: normalizeObjectTrack(objectTrackingSource.ball, "ball"),
    racket_head: normalizeObjectTrack(objectTrackingSource.racket_head, "racket_head"),
    racket_handle: normalizeObjectTrack(objectTrackingSource.racket_handle, "racket_handle"),
    racket_axis: normalizeObjectTrack(objectTrackingSource.racket_axis, "racket_axis"),
  };
  const contactSource = objectTrackingSource.contact_candidate && typeof objectTrackingSource.contact_candidate === "object" ? objectTrackingSource.contact_candidate : null;
  const contactCandidate = contactSource ? {
    status: cleanText(contactSource.status, 50) || "not_observable",
    candidate: contactSource.candidate && typeof contactSource.candidate === "object" ? {
      timestamp_ms: finite(contactSource.candidate.timestamp_ms),
      distance_image_ratio: finite(contactSource.candidate.distance_image_ratio),
      ball_timestamp_ms: finite(contactSource.candidate.ball_timestamp_ms),
      racket_timestamp_ms: finite(contactSource.candidate.racket_timestamp_ms),
      temporal_delta_ms: finite(contactSource.candidate.temporal_delta_ms),
    } : null,
    aligned_samples: Math.max(0, Math.min(120, Math.floor(finite(contactSource.aligned_samples) ?? 0))),
    eligible_samples: Math.max(0, Math.min(120, Math.floor(finite(contactSource.eligible_samples) ?? 0))),
    explanation: cleanText(contactSource.explanation, 500),
    coach_confirmation_required: true,
    limitations: Array.isArray(contactSource.limitations) ? contactSource.limitations.slice(0, 8).map((item: any) => cleanText(item, 240)).filter(Boolean) : [],
  } : null;
  const temporalSource = value.temporal_phase_map && typeof value.temporal_phase_map === "object" ? value.temporal_phase_map : {};
  const temporalPhases = Array.isArray(temporalSource.phases) ? temporalSource.phases.slice(0, 3).map((phase: any) => ({
    id: cleanText(phase?.id, 60),
    label: cleanText(phase?.label, 100),
    start_seconds: finite(phase?.start_seconds),
    end_seconds: finite(phase?.end_seconds),
    keyframe_timestamps: Array.isArray(phase?.keyframe_timestamps) ? phase.keyframe_timestamps.slice(0, 8).map((value: any) => finite(value)).filter((value: number | null) => value !== null) : [],
    keyframe_count: Math.max(0, Math.min(120, Math.floor(finite(phase?.keyframe_count) ?? 0))),
    confidence: cleanText(phase?.confidence, 30) || "faible",
    basis: cleanText(phase?.basis, 300) || cleanText(phase?.evidence_status, 80),
    indicators: phase?.indicators && typeof phase.indicators === "object" ? Object.fromEntries(Object.entries(phase.indicators).slice(0, 12).map(([key, item]) => [cleanText(key, 80), finite(item)]).filter(([key, item]) => key && item !== null)) : {},

  })).filter((phase: any) => phase.id && phase.start_seconds !== null && phase.end_seconds !== null) : [];
  const temporalPhaseMap = {
    available: temporalSource.available === true && temporalPhases.length > 0,
    method: cleanText(temporalSource.method, 80) || "equal_temporal_thirds",
    phases: temporalPhases,
    peak_wrist_motion_seconds: finite(temporalSource.peak_wrist_motion_seconds),
    usable_wrist_speed_samples: Math.max(0, Math.min(120, Math.floor(finite(temporalSource.usable_wrist_speed_samples) ?? 0))),
    total_pose_frames: Math.max(0, Math.min(120, Math.floor(finite(temporalSource.total_pose_frames) ?? 0))),
    evidence_status: cleanText(temporalSource.evidence_status, 80) || "temporal_navigation_only",
    limitations: Array.isArray(temporalSource.limitations) ? temporalSource.limitations.slice(0, 8).map((item: any) => cleanText(item, 240)).filter(Boolean) : [],
    impact_detection: "not_detected",
    coach_validation_required: true,
    note: cleanText(temporalSource.note, 500) || "Repères temporels uniquement ; phases biomécaniques et contact non détectés.",
  };
  return {
    version: 1,
    stroke_type: cleanText(value.stroke_type, 40) || "general",
    handedness: value.handedness === "left" ? "left" : "right",
    phases: {
      available: phaseSource.available === true && phases.length > 0,
      phases,
      impact_detection: "not_detected",
      note: cleanText(phaseSource.note, 500) || "Les phases sont des repères temporels approximatifs ; le contact balle-raquette n’est pas détecté.",
    },
    indicators,
    targeted_keyframes: targetedKeyframes,
    keyframe_selection: keyframeSelection,
    temporal_phase_map: temporalPhaseMap,
    object_tracking: objectTracking.ball || objectTracking.racket_head || objectTracking.racket_handle || objectTracking.racket_axis ? { ...objectTracking, contact_candidate: contactCandidate } : null,
    object_detection_note: cleanText(value.object_detection_note, 400),
    measured_indicators: indicators.filter((item: any) => item.status === "measured_context_only").length,
    manual_review_indicators: indicators.filter((item: any) => item.status !== "measured_context_only").length,
    safety_note: cleanText(value.safety_note, 500) || "Mesures descriptives 2D uniquement ; validation du coach nécessaire.",
  };
}

function buildLocalReport(pose: any, theme: string, objective: string, strokeContext: any = {}) {
  const frames = pose.frames || [];
  const visible = frames.filter((frame: any) => frame.visibility >= 0.45);
  const meanVisibility = pose.summary?.mean_visibility ?? 0;
  const requestedSamples = Math.max(frames.length, Math.floor(finite(pose.summary?.samples_requested) ?? frames.length));
  const detectionCoverage = requestedSamples > 0 ? frames.length / requestedSamples : 0;
  const confidence = frames.length >= 12 && meanVisibility >= 0.78 && detectionCoverage >= 0.5
    ? "élevée"
    : frames.length >= 7 && meanVisibility >= 0.58 && detectionCoverage >= 0.35
      ? "moyenne"
      : "faible";
  const keys = ["left_knee","right_knee","left_elbow","right_elbow","left_arm_torso","right_arm_torso","leg_spread"];
  const stats: Record<string, any> = {};
  for (const key of keys) stats[key] = angleStats(visible, key);
  const labels: Record<string,string> = {
    left_knee:"genou gauche",right_knee:"genou droit",left_elbow:"coude gauche",right_elbow:"coude droit",
    left_arm_torso:"angle bras-tronc gauche",right_arm_torso:"angle bras-tronc droit",leg_spread:"ouverture des jambes",
  };
  const phases = frames.length ? [frames[0], frames[Math.floor((frames.length-1)/2)], frames[frames.length-1]]
    .filter((frame: any, index: number, list: any[]) => list.findIndex((item: any) => item.timestamp === frame.timestamp) === index)
    .map((frame: any, index: number) => {
      const a = frame.joint_angles || {};
      const details = [
        "genoux G/D : " + formatAngle(a.left_knee) + " / " + formatAngle(a.right_knee),
        "coudes G/D : " + formatAngle(a.left_elbow) + " / " + formatAngle(a.right_elbow),
        "bras-tronc G/D : " + formatAngle(a.left_arm_torso) + " / " + formatAngle(a.right_arm_torso),
      ];
      return { phase: ["Échantillon initial","Échantillon intermédiaire","Échantillon final"][index], timestamp: frame.timestamp.toFixed(2) + " s", observation: "Mesures 2D estimées à cet instant : " + details.join(" ; ") + ". Il s’agit d’un relevé géométrique, pas d’une interprétation technique du geste." };
    }) : [];
  const metricLabels: Record<string,string> = {
    shoulder_tilt_deg:"Inclinaison de la ligne des épaules",
    pelvis_tilt_deg:"Inclinaison de la ligne du bassin",
    shoulder_pelvis_tilt_difference_deg:"Différence d’inclinaison épaules-bassin",
    trunk_lean_from_vertical_deg:"Inclinaison apparente du tronc",
    left_knee_flexion_proxy_deg:"Flexion estimée du genou gauche",
    right_knee_flexion_proxy_deg:"Flexion estimée du genou droit",
    left_elbow_interior_angle_deg:"Angle du coude gauche",
    right_elbow_interior_angle_deg:"Angle du coude droit",
    left_elbow_height_relative_to_shoulder_ratio:"Hauteur relative du coude gauche par rapport à l’épaule",
    right_elbow_height_relative_to_shoulder_ratio:"Hauteur relative du coude droit par rapport à l’épaule",
    stance_width_to_body_height_ratio:"Écartement des appuis rapporté à la taille visible",
    body_center_path_image_ratio:"Déplacement apparent du bassin dans l’image",
  };
  const targetedMetricKeys = new Set((normalizeTargetedEvidence(strokeContext.targeted_evidence)?.indicators || []).flatMap((item: any) =>
    (item.measurements || []).map((measurement: any) =>
      measurement.key === "left_elbow" ? "left_elbow_interior_angle_deg" :
      measurement.key === "right_elbow" ? "right_elbow_interior_angle_deg" : measurement.key)
  ));
  const technicalReadout = Object.entries(pose.summary?.metrics || {}).map(([key, value]: [string, any]) => ({
    key, label:metricLabels[key] || key, unit:key.includes("ratio") ? "ratio image" : "°",
    mean:finite(value?.mean), min:finite(value?.min), max:finite(value?.max),
    total:finite(value?.total), valid_samples:finite(value?.valid_samples) ?? 0,
    note:value?.note || "Mesure descriptive 2D dépendante du cadrage ; à interpréter avec la vidéo.",
  })).filter((item:any)=>targetedMetricKeys.has(item.key) && item.valid_samples>=4);
  const strengths: string[] = [];
  if (frames.length) strengths.push("Repères corporels détectés sur " + frames.length + " images échantillonnées ; " + visible.length + " présentent une visibilité suffisante pour les mesures.");
  if (meanVisibility >= 0.7) strengths.push("La silhouette est globalement bien détectée sur la séquence. Cela décrit la qualité de détection, pas la qualité du geste.");
  const corrections: any[] = [];
  const criterionLabel=cleanText(strokeContext.criterion_label,180);
  const subtheme=cleanText(strokeContext.subtheme,120);
  const criterionFocusText=criterionLabel.toLocaleLowerCase("fr");
  const drillCatalog = [
    {match:/lancer/,name:"Service à blanc en trois temps",setup:"Sans chercher la puissance : répéter la préparation, la position armée puis l’accompagnement, 3 séries de 6 répétitions. Filmer de profil puis de derrière.",goal:"Conserver un lancer reproductible et une séquence fluide, validés visuellement par le coach.",success:"Au moins 5 répétitions sur 6 avec un lancer dans la zone choisie et un équilibre contrôlé."},
    {match:/retour/,name:"Retour de service avec intention",setup:"Alterner 8 premières balles et 8 deuxièmes balles simulées. Ajuster la position de départ, déclencher le split-step à la frappe adverse et choisir une grande zone de retour.",goal:"Stabiliser le déclenchement, la préparation compacte et l’intention de retour selon le type de service.",success:"Atteindre la zone convenue sur 6 retours sur 8, avec un replacement immédiat."},
    {match:/deplacement|déplacement|appui|replacement/,name:"Déplacements : split-step, premier pas et replacement",setup:"Effectuer 3 séries de 6 déplacements latéraux et avant-arrière. Le coach donne le signal, le joueur déclenche, ajuste ses pas et revient au centre.",goal:"Coordonner déclenchement, premier pas, ajustements et replacement.",success:"Réaliser 5 séquences sur 6 avec un déclenchement au bon moment et un retour équilibré."},
    {match:/volee|volée/,name:"Volée bloquée et replacement",setup:"Le coach envoie 8 balles côté coup droit puis 8 côté revers. Préparer tôt, jouer devant soi, puis retrouver une base stable.",goal:"Prise de balle précoce et replacement après chaque volée.",success:"Enchaîner 6 volées sur 8 dans la zone demandée sans perdre l’équilibre."},
    {match:/flexion|genou|jambes|position basse/,name:"Shadow swing avec flexion contrôlée",setup:"Réaliser 3 séries de 6 frappes à blanc. Fléchir progressivement les jambes à la préparation puis pousser au moment de la frappe, sans exagérer l’amplitude.",goal:"Coordonner flexion, poussée et équilibre sur le coup choisi.",success:"Réaliser 5 répétitions sur 6 avec une flexion contrôlée et une tête stable."},
    {match:/rotation|epaule|épaule|preparation|préparation/,name:"Préparation épaules puis accélération",setup:"Sans balle, effectuer 3 séries de 8 répétitions : tourner les épaules à la préparation, marquer un temps, puis accompagner la frappe avec relâchement.",goal:"Dissocier la préparation du déclenchement du bras et conserver une séquence fluide.",success:"Le coach valide 6 répétitions sur 8 avec une préparation identifiable et sans précipitation."},
    {match:/coude|bras|relachement|relâchement|poignet/,name:"Répétition du trajet de bras",setup:"Effectuer 3 séries de 8 gestes à vitesse lente, puis 8 frappes à intensité modérée. Le coach observe le trajet et le relâchement sans imposer un angle universel.",goal:"Rendre le trajet du bras régulier et adapté à la prise et au coup.",success:"Le joueur reproduit le trajet demandé sur 6 répétitions sur 8."},
    {match:/distance|placement|appui|deplacement|déplacement|replacement|equilibre|équilibre/,name:"Pas d’ajustement avant la frappe",setup:"Sur 3 séries de 8 balles, le coach varie légèrement la profondeur et la largeur. Le joueur ajuste ses appuis avant de frapper puis se replace.",goal:"Trouver une distance de frappe confortable et terminer équilibré.",success:"Sur 6 balles sur 8, le joueur ajuste ses appuis avant la frappe et termine en équilibre."},
    {match:/prise de balle|contact|point de frappe|frappe devant/,name:"Repère de zone de frappe",setup:"Le coach distribue des balles lentes et demande au joueur de frapper dans une zone repère placée devant le côté de frappe. 3 séries de 8 balles.",goal:"Stabiliser une zone de contact adaptée au coup et à la latéralité.",success:"Atteindre la zone de frappe convenue sur 6 balles sur 8."},
    {match:/coup droit|revers|slice|lift/,name:"Répétition technique puis cible",setup:"Faire 6 gestes à blanc en insistant sur le critère choisi, puis 2 séries de 8 balles vers une grande cible. Alterner observation et répétition.",goal:"Transférer le critère technique dans une frappe réelle.",success:"Le coach observe le critère choisi sur 6 frappes sur 8."},
  ];
  const selectedDrill=drillCatalog.find(item=>item.match.test(criterionFocusText));
  const checklistTemplates: Record<string, Array<[string,string]>> = {
    forehand:[["Lecture et préparation","Le joueur identifie-t-il la trajectoire et prépare-t-il avant le rebond ?"],["Organisation des appuis","La base est-elle adaptée à la hauteur et à la profondeur de balle ?"],["Rotation et placement","Les épaules et le bassin s’organisent-ils avant l’accélération ?"],["Zone de frappe","Le contact se fait-il dans une zone confortable et suffisamment devant le corps ?"],["Accompagnement","La raquette poursuit-elle la direction et l’intention choisies ?"],["Replacement","Le joueur retrouve-t-il une position utile après la frappe ?"]],
    backhand:[["Préparation et prise","La préparation et la prise sont-elles adaptées au revers à une ou deux mains ?"],["Rotation des épaules","Le joueur s’organise-t-il tôt avec les épaules ?"],["Distance à la balle","Les appuis permettent-ils de conserver un espace de frappe confortable ?"],["Zone de frappe","Le contact est-il effectué dans la zone adaptée à la forme de revers ?"],["Accompagnement","Le bras libre et le tronc accompagnent-ils le geste sans déséquilibre ?"],["Replacement","Le joueur récupère-t-il après la frappe ?"]],
    serve:[["Position de départ","La posture et le placement des pieds sont-ils stables et adaptés ?"],["Lancer de balle","Le lancer est-il reproductible et dans la zone de frappe souhaitée ?"],["Position armée","La position trophée est-elle coordonnée et confortable ?"],["Poussée des jambes","L’impulsion est-elle coordonnée avec la montée du bras ?"],["Boucle et accélération","Le relâchement et la trajectoire de raquette sont-ils fluides ?"],["Point de contact","Le contact est-il effectué haut et dans la zone recherchée ?"],["Réception et équilibre","La réception permet-elle de se rééquilibrer et d’enchaîner ?"]],
    volley:[["Position d’attente","La raquette reste-t-elle prête devant le corps ?"],["Déclenchement","Le split-step et le premier déplacement sont-ils synchronisés ?"],["Préparation courte","Le geste reste-t-il compact, sans grand armé arrière ?"],["Contact","La prise de balle est-elle précoce et devant le corps ?"],["Accompagnement et replacement","Le joueur contrôle-t-il la direction puis se replace-t-il ?"]],
    return:[["Position de départ","Le joueur est-il prêt et équilibré avant le service adverse ?"],["Lecture du lancer","Le joueur identifie-t-il tôt la direction et la longueur du service ?"],["Déclenchement","Le split-step est-il synchronisé avec la frappe adverse ?"],["Premier déplacement","Le premier pas permet-il d’atteindre la balle sans se déséquilibrer ?"],["Préparation compacte","La préparation est-elle adaptée à la vitesse du service ?"],["Zone de retour","Le joueur choisit-il une zone de contact et une intention adaptées à la première ou deuxième balle ?"],["Enchaînement","Le joueur se replace-t-il après le retour ?"]],
    footwork:[["Position d’attente","La base est-elle dynamique et adaptée à la situation ?"],["Split-step","Le déclenchement est-il synchronisé avec la frappe adverse ?"],["Premier pas","Le premier appui est-il orienté vers la zone à couvrir ?"],["Pas d’ajustement","Le joueur ajuste-t-il la distance avant la frappe ?"],["Freinage et équilibre","Le joueur contrôle-t-il son centre de gravité à l’arrivée ?"],["Replacement","Le joueur récupère-t-il vers une position utile ?"]],
    slice:[["Préparation","La préparation est-elle précoce et adaptée à la balle ?"],["Orientation de raquette","La face de raquette est-elle adaptée à l’intention de trajectoire ?"],["Zone de contact","Le contact est-il réalisé devant et à une hauteur confortable ?"],["Trajectoire","Le geste accompagne-t-il la balle dans la direction choisie ?"],["Équilibre","Le joueur conserve-t-il son équilibre pendant et après la frappe ?"],["Replacement","Le joueur retrouve-t-il une position utile ?"]],
    smash:[["Placement sous la balle","Le joueur ajuste-t-il ses pas pour se placer sous la trajectoire ?"],["Préparation","La main libre aide-t-elle à suivre la balle et à organiser le corps ?"],["Position armée","La préparation du bras est-elle fluide et confortable ?"],["Contact","Le contact est-il haut et devant le corps ?"],["Impulsion et réception","L’impulsion est-elle maîtrisée et la réception équilibrée ?"],["Enchaînement","Le joueur retrouve-t-il rapidement une position de jeu ?"]],
  };
  const strokeType=cleanText(strokeContext.stroke_type,40)||"general";
  const requestedIndicators: string[]=Array.isArray(strokeContext.indicators)
    ? [...new Set<string>(strokeContext.indicators.map((value:any)=>cleanText(value,120)).filter((value:string)=>Boolean(value)))].slice(0,20)
    : [];
  const targetedEvidence=normalizeTargetedEvidence(strokeContext.targeted_evidence);
  const evidenceByIndicator=new Map((targetedEvidence?.indicators||[]).map((item:any)=>[item.indicator,item]));
  const coachChecklist=requestedIndicators.length
    ? requestedIndicators.map((criterion:string,index:number)=>({
        id:"indicator_"+(index+1),criterion,
        prompt:"Observer uniquement cet indicateur sur la séquence et noter ce qui est réellement visible. Ne pas déduire d’autres défauts techniques.",
        status:"to_review",automation:"manual",
        evidence:evidenceByIndicator.get(criterion)||null,
      }))
    : (checklistTemplates[strokeType]||[["Préparation","Le joueur s’organise-t-il suffisamment tôt ?"],["Appuis et équilibre","Les appuis sont-ils adaptés à la situation ?"],["Zone de frappe","Le joueur trouve-t-il une distance de frappe confortable ?"],["Accompagnement","Le geste correspond-il à l’intention de jeu ?"],["Replacement","Le joueur retrouve-t-il une position utile ?"]]).map(([criterion,prompt],index)=>({id:"check_"+(index+1),criterion,prompt,status:"to_review",automation:"manual"}));
  if(selectedDrill&&frames.length>=7&&meanVisibility>=0.58&&detectionCoverage>=0.35){
    corrections.push({
      priority:"Priorité de travail proposée · à confirmer par le coach",
      observation:"Le critère sélectionné est « "+cleanText(objective,180)+" ». Les repères corporels disponibles ne suffisent pas à confirmer seuls une erreur technique sur ce point.",
      correction:"Revoir la séquence au ralenti et confirmer le point avec le joueur avant de corriger. Observer une répétition supplémentaire sous un angle complémentaire si nécessaire.",
      exercise_name:selectedDrill.name,exercise_setup:selectedDrill.setup,
      verification_goal:selectedDrill.goal,success_criteria:selectedDrill.success,
      coach_confirmation_required:true,
    });
  }
  const limitations = [
    "Les mesures décrivent des repères corporels 2D. Elles ne permettent pas seules de valider un diagnostic technique tennis ; les points de correction restent à confirmer par le coach.",
    "Les angles sont calculés en 2D : la perspective, l’orientation de la caméra et les occultations peuvent modifier les valeurs.",
    "La vitesse de balle, les effets, la puissance, le point de contact raquette-balle et le timing exact ne sont pas mesurés.",
    "Les phases préparation, accélération, contact et accompagnement ne sont pas automatiquement identifiées avec fiabilité dans cette version ; les repères temporels sont des échantillons de la vidéo.",
    "Aucun angle idéal universel n’est appliqué : les valeurs dépendent du coup, de la phase, de la latéralité et du point de vue.",
  ];
  if (!pose.available || frames.length < 3 || meanVisibility < 0.45) {
    corrections.push({
      priority:"Priorité 1 · Qualité de la prise de vue",
      observation:"Les repères corporels sont trop peu nombreux ou trop peu visibles pour tirer une conclusion fiable.",
      correction:"Refaire une séquence avec le joueur entièrement dans le cadre, une caméra stable et les articulations non masquées.",
      exercise_name:"Nouvelle prise vidéo cadrée",
      exercise_setup:"Filmer 5 à 10 secondes depuis un angle stable, en gardant le corps entier et les pieds visibles.",
      verification_goal:"Obtenir au moins 4 images avec une visibilité correcte des articulations.",
      success_criteria:"Le corps et les deux pieds restent visibles sur la majorité des images.",
    });
  }
  const focus = !pose.available
    ? "Améliorer le cadrage pour permettre la détection des articulations."
    : meanVisibility < 0.55
      ? "Refaire une vidéo avec un cadrage plus stable et le corps entièrement visible."
      : "Revoir les repères 2D avec le joueur et confirmer visuellement le point technique à travailler avant de choisir une correction.";
  const summary = !pose.available
    ? "L’analyse locale n’a pas détecté suffisamment de repères corporels. Aucune conclusion technique n’est proposée."
    : "Analyse locale terminée pour la thématique « " + cleanText(theme,100) + " ». " +
      frames.length + " images ont été traitées sur l’appareil ; visibilité moyenne des repères : " +
      Math.round(meanVisibility*100) + " %. " +
      (cleanText(objective,300) ? "Geste / critère sélectionné : " + cleanText(objective,300) + ". " : "") +
      "Le résultat présente des mesures 2D et des repères temporels. Il ne constitue pas, à lui seul, un diagnostic technique du coup.";
  return {
    summary,
    next_session_focus: focus,
    phases,
    technical_readout: technicalReadout,
    coach_checklist: coachChecklist,
    strengths,
    corrections,
    confidence_scope: "La confiance mesure uniquement la qualité et la quantité des repères corporels détectés, pas la justesse d’un diagnostic technique tennis.",
    drills: selectedDrill ? [{name:selectedDrill.name,objective:selectedDrill.goal,setup:selectedDrill.setup,success_criteria:selectedDrill.success}] : [],
    limitations,
    confidence,
    pose_analysis: pose,
    local_analysis: { method:"MediaPipe Pose Landmarker Lite · mesures géométriques 2D et règles pédagogiques explicables", theme:cleanText(theme,100), objective:cleanText(objective,300), criterion_id:cleanText(strokeContext.criterion_id,100), criterion_label:criterionLabel, subtheme, indicators:requestedIndicators, targeted_evidence:targetedEvidence, phase_segmentation:targetedEvidence?.phases||null, object_tracking:targetedEvidence?.object_tracking||null, stroke_type:cleanText(strokeContext.stroke_type,40)||"general", handedness:cleanText(strokeContext.handedness,10)||"right", camera_view:cleanText(strokeContext.camera_view,20)||"unknown", camera_context_note:"La vue de caméra influence les mesures 2D. Les vues ne sont pas interchangeables et ne permettent pas de reconstituer seules la biomécanique 3D.", angle_statistics:stats, frames_with_usable_visibility:visible.length, samples_requested:requestedSamples, detection_coverage:Number(detectionCoverage.toFixed(2)) },
  };
}

Deno.serve(async (req: Request) => {
  const respond = (body: unknown, status = 200) => json(body, status, req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersForOrigin(req.headers.get("Origin")) });
  if (req.method !== "POST") return respond({ error: "Méthode non autorisée." }, 405);

  const authHeader = req.headers.get("Authorization");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!authHeader || !url || !anonKey) return respond({ error: "Authentification indisponible." }, 401);
  const supabase = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return respond({ error: "Session invalide. Reconnecte-toi." }, 401);

  let payload: any;
  try { payload = await req.json(); } catch { return respond({ error: "Requête invalide." }, 400); }
  const analysisId = String(payload?.analysis_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(analysisId)) return respond({ error: "Identifiant d’analyse invalide." }, 400);
  const pose = normalizePose(payload?.pose_analysis);
  const serializedPoseLength = JSON.stringify(pose).length;
  const { data: analysis, error: readError } = await supabase
    .from("coach_video_analyses")
    .select("id,coach_id,player_id,title,stroke_type,status,analysis_result,duration_seconds")
    .eq("id", analysisId).eq("coach_id", user.id).single();
  if (readError || !analysis) return respond({ error: "Analyse introuvable ou accès refusé." }, 404);
  const sourceDuration = finite(analysis.duration_seconds);
  if (sourceDuration === null || sourceDuration <= 0 || sourceDuration > 20) {
    return respond({ error: "Analyse refusée : la vidéo source doit être identifiable et ne pas dépasser 20 secondes." }, 422);
  }
  if (!pose.available || pose.frames.length < 3) {
    const message=pose.reason || "Détection corporelle insuffisante : aucune analyse technique fiable ne peut être produite.";
    await supabase.from("coach_video_analyses").update({status:"failed",analysis_error:message.slice(0,500),updated_at:new Date().toISOString()}).eq("id",analysisId).eq("coach_id",user.id);
    return respond({ error: message }, 422);
  }
  const analysisStart = finite(pose.summary?.analysis_start_seconds);
  const analysisEnd = finite(pose.summary?.analysis_end_seconds);
  if (analysisStart === null || analysisEnd === null || analysisStart < 0 || analysisEnd > sourceDuration || analysisEnd <= analysisStart || analysisEnd - analysisStart > 20) {
    return respond({ error: "Fenêtre d’analyse invalide : elle doit rester dans la vidéo source et ne pas dépasser 20 secondes." }, 422);
  }
  if (serializedPoseLength > 7_000_000) return respond({ error: "Les repères calculés sont trop volumineux. Essaie une vidéo plus courte." }, 413);

  const { error: markError } = await supabase.from("coach_video_analyses")
    .update({ status:"processing", analysis_error:null, updated_at:new Date().toISOString() })
    .eq("id", analysisId).eq("coach_id", user.id);
  if (markError) return respond({ error: "Impossible de démarrer l’analyse." }, 500);

  try {
    const requestedIndicators: string[]=Array.isArray(payload?.indicators)?payload.indicators.map((value:unknown)=>cleanText(value,120)).filter((value:string)=>Boolean(value)).slice(0,20):[];
    const report = buildLocalReport(pose, cleanText(payload?.theme,100), cleanText(payload?.objective,300), {stroke_type:payload?.stroke_type,handedness:payload?.handedness,camera_view:payload?.camera_view,criterion_id:payload?.criterion_id,criterion_label:payload?.criterion_label,subtheme:payload?.subtheme,indicators:requestedIndicators,targeted_evidence:payload?.targeted_evidence});
    // Preserve the original coach-selected context so interrupted analyses can be retried
    // on the exact same player, criterion, handedness, camera view and time window.
    const previousResult = analysis.analysis_result && typeof analysis.analysis_result === "object"
      ? analysis.analysis_result
      : {};
    const finalReport = mergeVideoAnalysisReport(previousResult, report);
    const { error: saveError } = await supabase.from("coach_video_analyses").update({
      status:"completed", analysis_result:finalReport, analysis_error:null,
      model_name:"MediaPipe Pose Landmarker Lite · local", confidence:finalReport.confidence,
      analyzed_at:new Date().toISOString(), updated_at:new Date().toISOString(),
    }).eq("id",analysisId).eq("coach_id",user.id);
    if (saveError) throw new Error("Analyse calculée mais impossible à enregistrer.");
    return respond({ success:true, analysis:finalReport });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur pendant l’analyse locale.";
    await supabase.from("coach_video_analyses").update({
      status:"failed", analysis_error:message.slice(0,500), updated_at:new Date().toISOString(),
    }).eq("id",analysisId).eq("coach_id",user.id);
    return respond({ error:message },500);
  }
});
