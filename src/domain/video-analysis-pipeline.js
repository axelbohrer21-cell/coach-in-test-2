/**
 * Orchestrateur pur du bilan vidéo local Coach In.
 * Ne lit aucun fichier, ne contacte aucun service et ne persiste aucune donnée.
 * L'appelant décide explicitement quand et où enregistrer le résultat.
 */
import { normalizeVideoPose } from './video-pose-normalization.js';
import { buildLocalReport } from './video-report.js';
import { segmentTennisPhases } from './video-segmentation.js';
import { buildFocusedTechnicalAnalysis } from './video-technique-focus.js';

export function buildLocalVideoAnalysis(poseInput, context = {}) {
  const strokeType = String(context.strokeType || 'general');
  const pose = normalizeVideoPose(poseInput);
  const report = buildLocalReport(pose, context.theme || '', context.objective || '', {
    stroke_type: strokeType,
    handedness: context.handedness || 'right',
    camera_view: context.cameraView || 'unknown',
    criterion_id: context.criterionId || '',
    criterion_label: context.criterionLabel || '',
    subtheme: context.subtheme || ''
  });
  const segmentation = segmentTennisPhases(pose.frames, { strokeType });
  const technicalFocus = buildFocusedTechnicalAnalysis(pose.frames, {
    strokeType, criterionLabel: context.criterionLabel || '', subtheme: context.subtheme || ''
  });
  return {
    ...report,
    video_segmentation: segmentation,
    technical_focus: technicalFocus,
    local_pipeline: {
      version: 1,
      method: 'normalisation locale → rapport pédagogique → segmentation indicative',
      generated_at: null,
      requires_coach_review: true,
      persistence_performed: false
    }
  };
}
