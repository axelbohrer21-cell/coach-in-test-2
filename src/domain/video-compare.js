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
