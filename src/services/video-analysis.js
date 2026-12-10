/**
 * Adaptateur de persistance du bilan vidéo calculé sur l'appareil.
 * Le calcul reste dans video-analysis-pipeline.js ; Supabase ne reçoit que
 * le bilan nécessaire à la synchronisation, jamais la vidéo brute ici.
 */
import { buildLocalVideoAnalysis } from '../domain/video-analysis-pipeline.js';

const MAX_SERIALIZED_POSE_LENGTH = 7_000_000;

export async function saveLocalVideoAnalysis({
  supabase,
  analysisId,
  coachId,
  previousResult = {},
  poseAnalysis,
  context = {}
}) {
  if (!supabase?.from || !analysisId || !coachId) {
    throw new Error('Contexte de sauvegarde vidéo incomplet.');
  }

  const report = buildLocalVideoAnalysis(poseAnalysis, context);
  const pose = report.pose_analysis;
  if (!pose.available || pose.frames.length < 3) {
    throw new Error(pose.reason || 'Détection corporelle insuffisante : aucune analyse fiable ne peut être produite.');
  }
  if (JSON.stringify(pose).length > MAX_SERIALIZED_POSE_LENGTH) {
    throw new Error('Les repères calculés sont trop volumineux. Essaie une vidéo plus courte.');
  }

  const table = supabase.from('coach_video_analyses');
  const processing = await table.update({
    status: 'processing',
    analysis_error: null,
    updated_at: new Date().toISOString()
  }).eq('id', analysisId).eq('coach_id', coachId);
  if (processing.error) throw new Error('Impossible de démarrer l’analyse.');

  const finalReport = {
    ...(previousResult && typeof previousResult === 'object' ? previousResult : {}),
    ...report,
    local_request: previousResult?.local_request || null
  };
  const saved = await table.update({
    status: 'completed',
    analysis_result: finalReport,
    analysis_error: null,
    model_name: 'MediaPipe Pose Landmarker Lite · local',
    confidence: finalReport.confidence,
    analyzed_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }).eq('id', analysisId).eq('coach_id', coachId);
  if (saved.error) {
    await table.update({
      status: 'failed',
      analysis_error: 'Analyse calculée mais impossible à enregistrer.'.slice(0, 500),
      updated_at: new Date().toISOString()
    }).eq('id', analysisId).eq('coach_id', coachId);
    throw new Error('Analyse calculée mais impossible à enregistrer.');
  }
  return finalReport;
}
