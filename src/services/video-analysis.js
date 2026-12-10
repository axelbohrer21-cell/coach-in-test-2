/**
 * Prépare et persiste un bilan calculé sur l'appareil.
 * La persistance est injectée par l'appelant afin de réutiliser le contrôle
 * optimiste updated_at déjà présent dans app.js et les politiques RLS existantes.
 */
import { buildLocalVideoAnalysis } from '../domain/video-analysis-pipeline.js';

const MAX_SERIALIZED_POSE_LENGTH = 7_000_000;

export async function saveLocalVideoAnalysis({ patchAnalysis, poseAnalysis, context = {} }) {
  if (typeof patchAnalysis !== 'function') {
    throw new Error('Le mécanisme sécurisé de sauvegarde du bilan est indisponible.');
  }
  const report = buildLocalVideoAnalysis(poseAnalysis, context);
  const pose = report.pose_analysis;
  if (!pose.available || pose.frames.length < 3) {
    throw new Error(pose.reason || 'Détection corporelle insuffisante : aucune analyse fiable ne peut être produite.');
  }
  if (JSON.stringify(pose).length > MAX_SERIALIZED_POSE_LENGTH) {
    throw new Error('Les repères calculés sont trop volumineux. Essaie une vidéo plus courte.');
  }
  await patchAnalysis(current => ({
    ...current,
    ...report,
    local_request: current?.local_request || null
  }), {
    status: 'completed',
    analysis_error: null,
    model_name: 'MediaPipe Pose Landmarker Lite · local',
    confidence: report.confidence,
    analyzed_at: new Date().toISOString()
  });
  return report;
}
