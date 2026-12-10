/**
 * Analyse technique ciblée sur le geste et le critère choisis par le coach.
 * Les observations sont calculées uniquement à partir des mesures MediaPipe locales.
 * Elles décrivent des géométries 2D et ne certifient pas un défaut technique.
 */
const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();

const PROFILES={
  forehand:{label:'Coup droit',metrics:['shoulder_tilt_deg','pelvis_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','stance_width_to_body_height_ratio'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  slice:{label:'Revers slicé',metrics:['shoulder_tilt_deg','pelvis_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','stance_width_to_body_height_ratio'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  smash:{label:'Smash',metrics:['shoulder_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  backhand:{label:'Revers',metrics:['shoulder_tilt_deg','pelvis_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','stance_width_to_body_height_ratio'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  serve:{label:'Service',metrics:['shoulder_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  volley:{label:'Volée',metrics:['shoulder_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','stance_width_to_body_height_ratio'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  return:{label:'Retour de service',metrics:['shoulder_tilt_deg','trunk_lean_from_vertical_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','stance_width_to_body_height_ratio','body_center_path_image_ratio'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]},
  footwork:{label:'Jeu de jambes et déplacements',metrics:['trunk_lean_from_vertical_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','stance_width_to_body_height_ratio','body_center_path_image_ratio'],landmarks:[11,12,23,24,25,26,27,28,29,30,31,32]},
  general:{label:'Geste général',metrics:['shoulder_tilt_deg','pelvis_tilt_deg','trunk_lean_from_vertical_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg'],landmarks:[11,12,13,14,15,16,23,24,25,26,27,28]}
};

const CRITERION_OVERRIDES=[
 {match:/lancer|service|coude haut|preparation.*service/,metrics:['shoulder_tilt_deg','trunk_lean_from_vertical_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg'],landmarks:[11,12,13,14,15,16]},
 {match:/flexion|jambes|appuis|position basse|poussee/,metrics:['left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','stance_width_to_body_height_ratio','trunk_lean_from_vertical_deg'],landmarks:[23,24,25,26,27,28]},
 {match:/rotation|epaule|preparation|bassin/,metrics:['shoulder_tilt_deg','pelvis_tilt_deg','shoulder_pelvis_tilt_difference_deg','trunk_lean_from_vertical_deg'],landmarks:[11,12,23,24]},
 {match:/coude|bras|relachement|poignet|accompagnement/,metrics:['left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','trunk_lean_from_vertical_deg'],landmarks:[11,12,13,14,15,16]},
 {match:/placement|distance|equilibre|replacement|deplacement/,metrics:['left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','stance_width_to_body_height_ratio','body_center_path_image_ratio'],landmarks:[23,24,25,26,27,28,29,30,31,32]}
];

const LABELS={
 shoulder_tilt_deg:'Alignement des épaules',pelvis_tilt_deg:'Orientation du bassin',shoulder_pelvis_tilt_difference_deg:'Différence épaules / bassin',
 trunk_lean_from_vertical_deg:'Inclinaison du tronc',left_knee_flexion_proxy_deg:'Flexion estimée du genou gauche',
 right_knee_flexion_proxy_deg:'Flexion estimée du genou droit',left_elbow_interior_angle_deg:'Angle du coude gauche',
 right_elbow_interior_angle_deg:'Angle du coude droit',stance_width_to_body_height_ratio:'Écartement relatif des appuis',
 body_center_path_image_ratio:'Déplacement apparent du bassin'
};
const isFiniteNumber=value=>typeof value==='number'&&Number.isFinite(value);

export function resolveVideoTechniqueFocus({strokeType='general',criterionLabel='',subtheme=''}={}){
 const profile=PROFILES[strokeType]||PROFILES.general;
 const text=normalize(criterionLabel+' '+subtheme);
 const override=CRITERION_OVERRIDES.find(item=>item.match.test(text));
 const keys=override?.metrics||profile.metrics;
 return {
  stroke_type:strokeType in PROFILES?strokeType:'general',
  gesture_label:profile.label,
  criterion_label:String(criterionLabel||'').slice(0,180),
  subtheme:String(subtheme||'').slice(0,120),
  focus_mode:'criterion_first',
  metric_keys:[...new Set(keys)],
  highlighted_landmarks:[...new Set(override?.landmarks||profile.landmarks)],
  scope:'Seules les mesures liées au geste et au critère sélectionnés sont mises en avant. Les autres mouvements ne sont pas interprétés comme des défauts.'
 };
}

export function buildFocusedTechnicalAnalysis(frames,context={}){
 const focus=resolveVideoTechniqueFocus(context);
 const source=Array.isArray(frames)?frames:[];
 const observations=focus.metric_keys.map(key=>{
  let values=source.map(frame=>frame?.frame_metrics?.[key]).filter(isFiniteNumber);
  if(key==='body_center_path_image_ratio'){
   const centers=source.map(frame=>frame?.frame_metrics).filter(metric=>isFiniteNumber(metric?.body_center_x)&&isFiniteNumber(metric?.body_center_y));
   values=centers.slice(1).map((point,index)=>Math.hypot(point.body_center_x-centers[index].body_center_x,point.body_center_y-centers[index].body_center_y));
  }
  if(values.length<3)return {key,label:LABELS[key]||key,status:'not_observable',valid_samples:values.length,unit:key.includes('ratio')?'ratio image':'°',message:'Pas assez d’images exploitables pour mesurer ce repère.'};
  const sorted=[...values].sort((a,b)=>a-b);
  return {key,label:LABELS[key]||key,status:'measured',unit:key.includes('ratio')?'ratio image':'°',mean:Number((values.reduce((sum,value)=>sum+value,0)/values.length).toFixed(3)),min:Number(sorted[0].toFixed(3)),max:Number(sorted[sorted.length-1].toFixed(3)),valid_samples:values.length,message:key==='body_center_path_image_ratio'?'Déplacement apparent entre images du centre du bassin, pas une vitesse réelle.':'Mesure descriptive sur les images visibles ; à interpréter avec la vidéo et l’angle de caméra.'};
 });
 const measured=observations.filter(item=>item.status==='measured');
 return {
  ...focus,
  status:measured.length?'measured':'insufficient_evidence',
  observations,
  measured_count:measured.length,
  summary:measured.length
   ?'Analyse ciblée : '+focus.gesture_label+(focus.criterion_label?' · '+focus.criterion_label:'')+'. '+measured.length+' repères liés à ce geste ont pu être mesurés.'
   :'Le geste choisi n’est pas suffisamment visible pour produire une lecture technique fiable. Refaire une prise avec le joueur entier dans le cadre.',
  coach_validation_required:true,
  limitations:['Les angles et trajectoires sont estimés en 2D à partir du corps visible.','MediaPipe Pose ne détecte pas la balle, la raquette ni le contact raquette-balle.','Aucun défaut technique ni score de qualité n’est attribué automatiquement.']
 };
}
