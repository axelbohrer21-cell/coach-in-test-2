export const MAX_VIDEO_DURATION_SECONDS = 20;
export const MAX_ANALYSIS_WINDOW_SECONDS = 20;

export function validateVideoDuration(value) {
  const duration = Number(value);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('La durée de cette vidéo ne peut pas être déterminée.');
  }
  if (duration > MAX_VIDEO_DURATION_SECONDS) {
    throw new Error('Vidéo refusée : la durée maximale est de 20 secondes. Découpe la vidéo dans Photos ou dans ton éditeur vidéo, puis importe le passage souhaité.');
  }
  return duration;
}

export function validateVideoAnalysisWindow(startValue, endValue, durationValue) {
  const start = Number(startValue);
  const end = Number(endValue);
  const duration = validateVideoDuration(durationValue);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > duration || end - start < 1 || end - start > MAX_ANALYSIS_WINDOW_SECONDS) {
    throw new Error('Sélectionne un passage valide d’au moins 1 seconde, compris dans la vidéo de 20 secondes maximum.');
  }
  return { start, end, duration };
}
