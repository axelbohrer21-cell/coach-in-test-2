/**
 * Repères biomécaniques automatiques dérivés des landmarks MediaPipe.
 * Coordonnées normalisées dans l'image ; aucune mesure 3D n'est inférée.
 */
export const BIOMECHANICAL_JOINTS = Object.freeze({
  nose:0,left_shoulder:11,right_shoulder:12,left_elbow:13,right_elbow:14,
  left_wrist:15,right_wrist:16,left_hip:23,right_hip:24,
  left_knee:25,right_knee:26,left_ankle:27,right_ankle:28,
  left_heel:29,right_heel:30,left_foot_index:31,right_foot_index:32
});
const SEGMENTS = Object.freeze([
  ["left_shoulder","right_shoulder"],["left_shoulder","left_elbow"],["left_elbow","left_wrist"],
  ["right_shoulder","right_elbow"],["right_elbow","right_wrist"],
  ["left_shoulder","left_hip"],["right_shoulder","right_hip"],["left_hip","right_hip"],
  ["left_hip","left_knee"],["left_knee","left_ankle"],
  ["right_hip","right_knee"],["right_knee","right_ankle"],
  ["left_ankle","left_foot_index"],["right_ankle","right_foot_index"]
]);
const ANGLES = Object.freeze([
  ["left_elbow","left_elbow"],["right_elbow","right_elbow"],
  ["left_knee","left_knee"],["right_knee","right_knee"],
  ["left_hip","left_hip"],["right_hip","right_hip"]
]);
export function buildBiomechanicalOverlay(landmarks,jointAngles={},minimumVisibility=0.45){
  if(!Array.isArray(landmarks)||landmarks.length<33) return {available:false,points:[],segments:[],angles:[],coordinate_system:"normalized_image_2d"};
  const points=Object.entries(BIOMECHANICAL_JOINTS).flatMap(([name,index])=>{
    const p=landmarks[index],visibility=Number(p?.visibility??p?.presence??0);
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||visibility<minimumVisibility)return [];
    return [{name,index,x:Number(p.x),y:Number(p.y),confidence:Number(visibility.toFixed(3))}];
  });
  const pointNames=new Set(points.map(p=>p.name));
  const segments=SEGMENTS.filter(([a,b])=>pointNames.has(a)&&pointNames.has(b)).map(([from,to])=>({from,to}));
  const angles=ANGLES.flatMap(([name,key])=>{
    const value=jointAngles[key];
    return Number.isFinite(value)?[{name,value_deg:Number(value),unit:"deg",coordinate_system:"image_2d"}]:[];
  });
  return {available:points.length>=6,points,segments,angles,coordinate_system:"normalized_image_2d",minimum_visibility:minimumVisibility,
    limitations:["Projection 2D dépendante du cadrage et de la perspective.","Les points masqués ou peu visibles sont omis.","Les angles sont des estimations dans le plan de l'image, pas des angles articulaires 3D."]};
}
