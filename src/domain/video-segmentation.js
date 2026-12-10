/**
 * Segmentation tennis locale et explicable à partir des repères MediaPipe.
 * Les phases sont des propositions : la vidéo échantillonnée à 10 Hz ne permet
 * pas de certifier le contact balle-raquette ni les événements très rapides.
 */
const LANDMARK_GROUPS = {
  trunk: [11, 12, 23, 24],
  wrists: [15, 16],
  ankles: [27, 28],
};
const PROTOCOLS = {
  forehand: ['Préparation', 'Accélération', 'Accompagnement', 'Replacement'],
  backhand: ['Préparation', 'Accélération', 'Accompagnement', 'Replacement'],
  serve: ['Préparation et lancer', 'Accélération', 'Accompagnement', 'Réception'],
  service: ['Préparation et lancer', 'Accélération', 'Accompagnement', 'Réception'],
  volley: ['Préparation', 'Prise de balle estimée', 'Accompagnement', 'Replacement'],
  return: ['Préparation', 'Déclenchement', 'Accompagnement', 'Replacement'],
  footwork: ['Position d’attente', 'Déclenchement', 'Déplacement', 'Replacement'],
  general: ['Mise en place', 'Mouvement principal', 'Accompagnement', 'Retour au calme'],
};
const finite = value => typeof value === 'number' && Number.isFinite(value);
const visible = point => point && finite(point.x) && finite(point.y) && (point.visibility ?? 1) >= .4;

function unavailable(reason, strokeType = 'general') {
  return {
    available: false,
    reason,
    stroke_type: strokeType,
    confidence: 'très faible',
    warning: 'Découpage indisponible : les repères corporels sont insuffisants. Aucune phase technique ne doit être déduite.',
    segments: [],
    motion: [],
  };
}
function centerOf(landmarks, indices) {
  const points = indices.map(index => landmarks?.[index]).filter(visible);
  if (!points.length) return null;
  return { x: points.reduce((sum,p)=>sum+p.x,0)/points.length, y: points.reduce((sum,p)=>sum+p.y,0)/points.length };
}
function frameEnergy(previous, current) {
  if (!previous?.landmarks || !current?.landmarks) return null;
  const weights = { trunk: .35, wrists: .4, ankles: .25 };
  let weighted = 0, total = 0;
  for (const [group, indices] of Object.entries(LANDMARK_GROUPS)) {
    const a = centerOf(previous.landmarks, indices), b = centerOf(current.landmarks, indices);
    if (!a || !b) continue;
    const visibility = Math.min(...indices.map(i => Math.min(previous.landmarks[i]?.visibility ?? 0,current.landmarks[i]?.visibility ?? 0)).filter(v=>v>0));
    const weight = weights[group] * (Number.isFinite(visibility) ? visibility : .5);
    weighted += Math.hypot(b.x-a.x,b.y-a.y) * weight;
    total += weight;
  }
  return total ? weighted/total : null;
}
const median = values => {
  const sorted=[...values].sort((a,b)=>a-b);
  if (!sorted.length) return 0;
  const middle=Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
};
function smooth(values) {
  return values.map((value,index) => {
    const window=values.slice(Math.max(0,index-1),Math.min(values.length,index+2)).filter(finite);
    return window.length ? window.reduce((a,b)=>a+b,0)/window.length : null;
  });
}

/**
 * @returns {object} Segments horodatés avec confiance et éléments justificatifs.
 * Aucun segment n'est une validation technique automatique.
 */
export function segmentTennisPhases(frames, { strokeType='general', minVisibility=.45 } = {}) {
  if (!Array.isArray(frames) || frames.length < 5) {
    return unavailable('Au moins cinq échantillons corporels sont nécessaires.', strokeType);
  }
  const ordered=frames.filter(frame=>finite(frame?.timestamp)&&Array.isArray(frame?.landmarks)).sort((a,b)=>a.timestamp-b.timestamp);
  if (ordered.length < 5) return unavailable('Pas assez d’échantillons corporels valides.', strokeType);
  const raw=ordered.map((frame,index)=>index===0?null:frameEnergy(ordered[index-1],frame));
  const motion=smooth(raw);
  const usable=motion.filter(finite);
  if (usable.length < 4) return unavailable('Les repères visibles ne permettent pas de suivre le mouvement.', strokeType);
  const baseline=median(usable);
  const peak=Math.max(...usable);
  // Ne pas inventer des phases lorsque le mouvement détecté est nul ou négligeable.
  if (peak < .0025) return unavailable('Aucun mouvement corporel suffisamment net n’a été détecté.', strokeType);
  const peakIndex=motion.indexOf(peak);
  const threshold=Math.max(.0025,baseline*1.8,peak*.16);
  let onsetIndex=motion.findIndex((value,index)=>index>0&&finite(value)&&value>=threshold);
  if(onsetIndex<0)onsetIndex=Math.max(1,Math.floor(ordered.length*.2));
  let decelerationIndex=ordered.length-1;
  for(let i=peakIndex+1;i<Math.min(motion.length-1,peakIndex+8);i++){
    if(finite(motion[i])&&motion[i]<=Math.max(threshold,peak*.38)&&finite(motion[i+1])&&motion[i+1]<=Math.max(threshold,peak*.38)){decelerationIndex=i;break;}
  }
  const start=ordered[0].timestamp, end=ordered[ordered.length-1].timestamp;
  const onset=ordered[onsetIndex]?.timestamp??start;
  const peakTime=ordered[Math.max(onsetIndex,peakIndex)]?.timestamp??onset;
  const deceleration=ordered[Math.max(peakIndex,decelerationIndex)]?.timestamp??end;
  const labels=PROTOCOLS[strokeType]||PROTOCOLS.general;
  const boundaries=[start,onset,peakTime,deceleration,end].map(value=>Math.max(start,Math.min(end,value)));
  const ranges=[
    [boundaries[0],boundaries[1]],
    [boundaries[1],boundaries[2]],
    [boundaries[2],boundaries[3]],
    [boundaries[3],boundaries[4]],
  ];
  const meanVisibility=ordered.reduce((sum,frame)=>sum+(finite(frame.visibility)?frame.visibility:0),0)/ordered.length;
  const confidence=ordered.length>=20&&meanVisibility>=.75?'moyenne':ordered.length>=8&&meanVisibility>=minVisibility?'faible':'très faible';
  const segments=ranges.map(([from,to],index)=>({
    id:'phase-'+(index+1),
    label:labels[index],
    start_seconds:Number(from.toFixed(2)),
    end_seconds:Number(to.toFixed(2)),
    duration_seconds:Number(Math.max(0,to-from).toFixed(2)),
    confidence,
    status:'to_review',
    evidence:index===0?'Début de séquence analysée.':index===1?'Hausse du mouvement corporel détectée.':index===2?'Pic de déplacement apparent des repères corporels.':'Diminution du mouvement apparent après le pic.',
    coach_validation_required:true,
  })).filter(segment=>segment.duration_seconds>=.05);
  return {
    available:segments.length>0,
    method:'MediaPipe landmarks · énergie de mouvement 2D lissée',
    stroke_type:strokeType,
    confidence,
    warning:'Découpage indicatif basé sur des échantillons corporels. Le contact balle-raquette et les phases techniques exactes ne sont pas certifiés.',
    segments,
    motion:ordered.map((frame,index)=>({timestamp:frame.timestamp,energy:finite(motion[index])?Number(motion[index].toFixed(5)):null})),
    events:{movement_onset_seconds:Number(onset.toFixed(2)),peak_motion_seconds:Number(peakTime.toFixed(2)),deceleration_seconds:Number(deceleration.toFixed(2))},
  };
}
