export const VIDEO_SYNC_TOLERANCE_SECONDS=0.12;
export function videoSyncCorrection(sourceTime,targetTime,tolerance=VIDEO_SYNC_TOLERANCE_SECONDS){
  const source=Number(sourceTime),target=Number(targetTime),limit=Number(tolerance);
  if(!Number.isFinite(source)||!Number.isFinite(target)||source<0||target<0||!Number.isFinite(limit)||limit<0)return null;
  return Math.abs(source-target)>limit?source:null;
}
export function videoSyncPlaybackAction(eventType,targetPaused){
  if(eventType==='play'&&targetPaused)return 'play';
  if(eventType==='pause'&&!targetPaused)return 'pause';
  return null;
}

/**
 * Estime la durée d'une image à partir des écarts mediaTime observés.
 * Cette estimation reflète les images présentées par le navigateur, pas nécessairement
 * chaque image encodée (notamment sur les vidéos VFR ou les ralentis haute fréquence).
 */
export function estimateFrameDuration(intervals,fallback=1/30){
  const safeFallback=Number.isFinite(Number(fallback))&&Number(fallback)>0?Number(fallback):1/30;
  if(!Array.isArray(intervals))return safeFallback;
  const values=intervals.map(Number).filter(value=>Number.isFinite(value)&&value>=1/500&&value<=.15).sort((a,b)=>a-b);
  if(values.length<3)return safeFallback;
  const middle=Math.floor(values.length/2);
  const median=values.length%2?values[middle]:(values[middle-1]+values[middle])/2;
  return Number(median.toFixed(6));
}

