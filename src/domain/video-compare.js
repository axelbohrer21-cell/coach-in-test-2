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

/**
 * Les écarts de mesures ne sont valables que si la prise de vue et la tâche sont comparables.
 * La comparaison côte à côte reste possible même lorsque ces conditions ne sont pas réunies.
 */
export function videoMetricComparisonCompatibility(current={},previous={},currentDuration,previousDuration){
  const value=(context,key)=>String(context?.[key]??'').trim();
  const currentCamera=value(current,'camera_view'),previousCamera=value(previous,'camera_view');
  if(!currentCamera||!previousCamera||currentCamera==='unknown'||previousCamera==='unknown'||currentCamera!==previousCamera){
    return {compatible:false,reason:'Angle de caméra différent ou non renseigné : comparaison des mesures désactivée.'};
  }
  const currentHand=value(current,'handedness'),previousHand=value(previous,'handedness');
  if(!currentHand||!previousHand||currentHand!==previousHand){
    return {compatible:false,reason:'Latéralité différente ou non renseignée : comparaison des mesures désactivée.'};
  }
  const sameCriterion=Boolean(value(current,'criterion_id')&&value(previous,'criterion_id')&&value(current,'criterion_id')===value(previous,'criterion_id'))||
    Boolean(value(current,'criterion_label')&&value(previous,'criterion_label')&&value(current,'criterion_label')===value(previous,'criterion_label'));
  if(!sameCriterion)return {compatible:false,reason:'Critère technique différent ou non renseigné : comparaison vidéo possible, mais pas de comparaison des mesures.'};
  if(value(current,'subtheme')!==value(previous,'subtheme')){
    return {compatible:false,reason:'Sous-thème différent : les gestes ne sont pas strictement comparables.'};
  }
  const currentSeconds=Number(currentDuration),previousSeconds=Number(previousDuration);
  const similarDuration=Number.isFinite(currentSeconds)&&currentSeconds>0&&Number.isFinite(previousSeconds)&&previousSeconds>0&&
    Math.abs(currentSeconds-previousSeconds)<=Math.max(1,currentSeconds*.25);
  if(!similarDuration)return {compatible:false,reason:'Durées de séquence trop différentes ou non renseignées : les moyennes ne sont pas directement comparables.'};
  return {compatible:true,reason:''};
}
