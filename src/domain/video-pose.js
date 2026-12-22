const MEDIAPIPE_WASM_PATH='/mediapipe/wasm';
const MODEL_URL='/mediapipe/pose_landmarker_lite.task';
const OBJECT_MODEL_URL='/mediapipe/efficientdet_lite0.tflite';
import { MAX_ANALYSIS_WINDOW_SECONDS, validateVideoDuration } from './video-constraints.js';
import { buildBiomechanicalOverlay } from './video-biomechanical-overlay.js';
import { trackDetectedObjectCandidates } from './video-object-tracking.js';
import { updatePoseContinuity } from './video-pose-continuity.js';
import { selectLockedPoseCandidate } from './video-pose-identity.js';
const MIN_SAMPLES=20,MAX_SAMPLES=1000,SAMPLES_PER_SECOND=30,MAX_OVERLAYS=8;

/** Return only a genuinely analysed, tracked pose close to the playback time. */

/** Keep playback angle indicators strictly scoped to criterion labels saved on that frame. */
export function filterPlaybackJointAngles(angles, criterionLabels = []) {
  if (!angles || typeof angles !== 'object' || !Array.isArray(criterionLabels)) return [];
  const text = criterionLabels.filter(value => typeof value === 'string').join(' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const allowed = /coude|elbow/.test(text) ? 'elbow' : /genou|knee/.test(text) ? 'knee' : null;
  if (!allowed) return [];
  const side = /\b(droit|droite|right)\b/.test(text) ? 'right'
    : /\b(gauche|left)\b/.test(text) ? 'left' : null;
  return [
    ['left_elbow','Coude G','elbow','left'], ['right_elbow','Coude D','elbow','right'],
    ['left_knee','Genou G','knee','left'], ['right_knee','Genou D','knee','right']
  ].filter(([key,,joint,frameSide]) => joint === allowed && (!side || side === frameSide) && Number.isFinite(angles[key]))
   .map(([key,label]) => ({key,label,value:angles[key]}));
}

export function selectObservedPoseFrameForPlayback(frames, mediaTime, maxGapSeconds = 0.05) {
  if (!Array.isArray(frames) || !Number.isFinite(Number(mediaTime))) return null;
  const time = Number(mediaTime);
  const tolerance = Number.isFinite(Number(maxGapSeconds)) ? Math.max(0, Number(maxGapSeconds)) : 0.05;
  let nearest = null, nearestGap = Infinity;
  for (const frame of frames) {
    if (!Number.isFinite(frame?.timestamp)) continue;
    const gap = Math.abs(frame.timestamp - time);
    if (gap <= tolerance && gap < nearestGap) {
      nearest = frame;
      nearestGap = gap;
    }
  }
  // The closest analysed sample is authoritative, including an explicit lost
  // or uncertain sample. Never bridge that gap with a neighbouring old pose.
  if (nearest?.tracking_status !== 'tracked' ||
      !Array.isArray(nearest?.landmarks) || nearest.landmarks.length < 33) return null;
  return nearest;
}

export function shouldRenderPoseOverlay(visibility){const value=Number(visibility);return Number.isFinite(value)&&value>=.65;}
export function classifyPoseIdentityTrackingStatus(identityStatus){
  const status=String(identityStatus||'');
  if(status==='occluded')return 'occluded';
  if(status==='identity_uncertain')return 'identity_uncertain';
  if(status==='identity_lost')return 'identity_lost';
  if(status==='selection_required')return 'selection_required';
  if(status==='not_selected')return 'not_selected';
  return null;
}
const isUsablePosePoint=point=>Number.isFinite(Number(point?.x))&&Number.isFinite(Number(point?.y))&&Number(point.x)>=0&&Number(point.x)<=1&&Number(point.y)>=0&&Number(point.y)<=1&&Number.isFinite(Number(point?.visibility))&&Number(point.visibility)>=.45;
export function classifyPoseJointTracking(landmarks){
  if(!Array.isArray(landmarks)||landmarks.length<33)return [];
  return landmarks.map((point,index)=>{const raw=Number(point?.visibility??0),visibility=Number.isFinite(raw)?Math.max(0,Math.min(1,raw)):0;const usable=isUsablePosePoint(point);return {joint_index:index,status:usable&&visibility>=.65?'tracked':usable&&visibility>=.45?'low_confidence':'lost',visibility:Number(visibility.toFixed(3))};});
}
export function calculatePoseSampleCount(durationSeconds,targetFps=SAMPLES_PER_SECOND){
  const duration=Number(durationSeconds),rate=Number(targetFps);
  if(!Number.isFinite(duration)||duration<1||!Number.isFinite(rate)||![20,24,30,50].includes(rate))return 0;
  return Math.min(MAX_SAMPLES,Math.max(MIN_SAMPLES,Math.floor(duration*rate)));
}

export function chooseAdaptivePoseSamplingRate(requestedFps,inferenceDurations=[]){
  const requested=Number(requestedFps);
  if(![20,24,30,50].includes(requested)||requested===20)return 20;
  const samples=(Array.isArray(inferenceDurations)?inferenceDurations:[])
    .map(Number).filter(value=>Number.isFinite(value)&&value>=0).sort((a,b)=>a-b);
  if(samples.length<8)return requested;
  const p95=samples[Math.min(samples.length-1,Math.ceil(samples.length*.95)-1)];
  if(p95>55)return 20;
  if(requested>=50&&p95>30)return 30;
  if(requested>=30&&p95>45)return 20;
  return requested;
}

export function updateAdaptivePoseSamplingRate(currentFps,requestedFps,inferenceDurations=[]){
  const current=Number(currentFps),requested=Number(requestedFps);
  if(![20,24,30,50].includes(current)||![20,24,30,50].includes(requested))return 20;
  // La cadence peut diminuer si la charge augmente, mais ne remonte pas
  // automatiquement pendant une même analyse : cela évite les oscillations.
  return Math.min(current,chooseAdaptivePoseSamplingRate(requested,inferenceDurations));
}
const midpoint=(a,b)=>a&&b&&isUsablePosePoint(a)&&isUsablePosePoint(b)?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,visibility:Math.min(a.visibility??0,b.visibility??0)}:null;
const lineTilt=(a,b)=>a&&b&&isUsablePosePoint(a)&&isUsablePosePoint(b)?Number((Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI).toFixed(1)):null;
const verticalLean=(top,bottom)=>top&&bottom&&isUsablePosePoint(top)&&isUsablePosePoint(bottom)?Number((Math.atan2(top.x-bottom.x,bottom.y-top.y)*180/Math.PI).toFixed(1)):null;
const angleDifference=(a,b)=>a===null||b===null?null:Number((((a-b+90)%180+180)%180-90).toFixed(1));
export function calculateFrameMetrics(landmarks){
  if(!Array.isArray(landmarks)||landmarks.length<33)return null;
  const shoulders=midpoint(landmarks[11],landmarks[12]),hips=midpoint(landmarks[23],landmarks[24]),ankles=midpoint(landmarks[27],landmarks[28]);
  const shoulderTilt=lineTilt(landmarks[11],landmarks[12]),pelvisTilt=lineTilt(landmarks[23],landmarks[24]);
  const bodyHeight=shoulders&&ankles&&shoulders.visibility>=.45&&ankles.visibility>=.45?Math.hypot(shoulders.x-ankles.x,shoulders.y-ankles.y):null;const torsoLength=shoulders&&hips&&shoulders.visibility>=.45&&hips.visibility>=.45?Math.hypot(shoulders.x-hips.x,shoulders.y-hips.y):null;
  const visible=(...ids)=>ids.every(i=>isUsablePosePoint(landmarks[i]));
  const kneeL=visible(23,25,27)?calculateAngle2D(landmarks[23],landmarks[25],landmarks[27]):null;
  const kneeR=visible(24,26,28)?calculateAngle2D(landmarks[24],landmarks[26],landmarks[28]):null;
  const elbowL=visible(11,13,15)?calculateAngle2D(landmarks[11],landmarks[13],landmarks[15]):null;
  const elbowR=visible(12,14,16)?calculateAngle2D(landmarks[12],landmarks[14],landmarks[16]):null;
  return {
    shoulder_tilt_deg:shoulderTilt,
    pelvis_tilt_deg:pelvisTilt,
    shoulder_pelvis_tilt_difference_deg:angleDifference(shoulderTilt,pelvisTilt),
    trunk_lean_from_vertical_deg:verticalLean(shoulders,hips),
    left_knee_interior_angle_deg:kneeL,right_knee_interior_angle_deg:kneeR,
    left_knee_flexion_proxy_deg:kneeL===null?null:180-kneeL,
    right_knee_flexion_proxy_deg:kneeR===null?null:180-kneeR,
    left_elbow_interior_angle_deg:elbowL,right_elbow_interior_angle_deg:elbowR,
    left_elbow_height_relative_to_shoulder_ratio:torsoLength&&torsoLength>.001&&visible(11,13)?Number(((landmarks[11].y-landmarks[13].y)/torsoLength).toFixed(3)):null,
    right_elbow_height_relative_to_shoulder_ratio:torsoLength&&torsoLength>.001&&visible(12,14)?Number(((landmarks[12].y-landmarks[14].y)/torsoLength).toFixed(3)):null,
    stance_width_to_body_height_ratio:bodyHeight&&bodyHeight>.001&&visible(27,28)?Number((Math.abs(landmarks[27].x-landmarks[28].x)/bodyHeight).toFixed(3)):null,
    body_center_x:hips&&hips.visibility>=.45?Number(hips.x.toFixed(4)):null,
    body_center_y:hips&&hips.visibility>=.45?Number(hips.y.toFixed(4)):null,
    camera_plane_note:'Indicateurs géométriques 2D dépendants du cadrage ; ils ne mesurent ni la rotation 3D ni la qualité technique à eux seuls.'
  };
}
export function summarizePoseTrackingCoverage(frames,durationSeconds,startSeconds=0){
  const duration=Number(durationSeconds),start=Number(startSeconds);
  const validDuration=Number.isFinite(duration)&&duration>0;
  const validStart=Number.isFinite(start)&&start>=0;
  if(!Array.isArray(frames)||!frames.length||!validDuration||!validStart)return {sample_count:0,detected_samples:0,coverage_ratio:0,longest_gap_seconds:validDuration?Number(duration.toFixed(3)):null};
  const end=start+duration;
  const ordered=[...frames].filter(frame=>Number.isFinite(Number(frame?.timestamp))&&Number(frame.timestamp)>=start&&Number(frame.timestamp)<=end).sort((a,b)=>a.timestamp-b.timestamp);
  const detected=ordered.filter(frame=>frame?.tracking_status==='tracked'&&Array.isArray(frame.landmarks)&&frame.landmarks.length>=33&&Number(frame.visibility)>=.65);
  let longest=0,previous=start;
  for(const frame of detected){const time=Number(frame.timestamp);longest=Math.max(longest,time-previous);previous=time;}
  longest=Math.max(longest,end-previous);
  return {sample_count:ordered.length,detected_samples:detected.length,coverage_ratio:ordered.length?Number((detected.length/ordered.length).toFixed(3)):0,longest_gap_seconds:Number(longest.toFixed(3)),tracking_threshold:0.65,window_start_seconds:Number(start.toFixed(3)),window_end_seconds:Number(end.toFixed(3))};
}
export function summarizeFrameMetrics(frames){
  const keys=['shoulder_tilt_deg','pelvis_tilt_deg','shoulder_pelvis_tilt_difference_deg','trunk_lean_from_vertical_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','left_elbow_height_relative_to_shoulder_ratio','right_elbow_height_relative_to_shoulder_ratio','stance_width_to_body_height_ratio'];
  const metrics={};
  for(const key of keys){
    const values=frames.filter(f=>f?.tracking_status==='tracked').map(f=>f.frame_metrics?.[key]).filter(v=>typeof v==='number'&&Number.isFinite(v)).sort((a,b)=>a-b);
    if(values.length)metrics[key]={mean:Number((values.reduce((s,v)=>s+v,0)/values.length).toFixed(2)),min:values[0],max:values[values.length-1],median:Number(values[Math.floor(values.length/2)].toFixed(2)),valid_samples:values.length};
  }
  const centerObservations=(Array.isArray(frames)?frames:[]).map((frame,sourceIndex)=>({frame,sourceIndex}))
    .filter(item=>item.frame?.tracking_status==='tracked'&&
      typeof item.frame?.frame_metrics?.body_center_x==='number'&&Number.isFinite(item.frame.frame_metrics.body_center_x)&&
      typeof item.frame?.frame_metrics?.body_center_y==='number'&&Number.isFinite(item.frame.frame_metrics.body_center_y));
  // Do not add a path segment across an untracked source frame: that would
  // turn two disconnected observations into a fictitious continuous trajectory.
  let pathTotal=0,pathSegments=0;
  for(let i=1;i<centerObservations.length;i++){
    const previous=centerObservations[i-1],current=centerObservations[i];
    if(current.sourceIndex!==previous.sourceIndex+1)continue;
    pathTotal+=Math.hypot(current.frame.frame_metrics.body_center_x-previous.frame.frame_metrics.body_center_x,
      current.frame.frame_metrics.body_center_y-previous.frame.frame_metrics.body_center_y);
    pathSegments++;
  }
  if(pathSegments>0){
    metrics.body_center_path_image_ratio={total:Number(pathTotal.toFixed(4)),valid_samples:pathSegments+1,
      observed_segments:pathSegments,note:'Déplacement apparent du centre du bassin dans l’image, calculé uniquement entre images suivies consécutives ; non vitesse réelle.'};
  }
  return metrics;
}
let poseRuntimeOverride=null;
let mediaPipeModulePromise=null;
export function setPoseRuntimeForTests(runtime){poseRuntimeOverride=runtime||null;}
async function loadMediaPipeRuntime(){
  if(poseRuntimeOverride)return poseRuntimeOverride;
  // Keep the large MediaPipe runtime out of the initial Coach In bundle.
  // It is downloaded only when a coach actually launches a video analysis.
  mediaPipeModulePromise ||= import('@mediapipe/tasks-vision');
  const mp=await mediaPipeModulePromise;
  if(!mp?.FilesetResolver||!mp?.PoseLandmarker)throw new Error('Le moteur MediaPipe local est incomplet dans cette version de Coach In.');
  try{
    const vision=await mp.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_PATH);
    return {mp,vision,source:'Coach In (moteur intégré)'};
  }catch(error){
    const detail=error?.message||String(error);
    throw new Error('Le moteur MediaPipe intégré n’a pas pu initialiser ses fichiers WASM locaux. Recharge Coach In puis réessaie. Détails : '+detail);
  }
}
const CONNECTIONS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[27,31],[28,30],[28,32],[15,17],[15,19],[16,18],[16,20]];
export const calculateAngle2D=(a,b,c)=>{if(!a||!b||!c||[a,b,c].some(p=>!isUsablePosePoint(p)))return null;const u=[a.x-b.x,a.y-b.y],v=[c.x-b.x,c.y-b.y],d=Math.hypot(...u)*Math.hypot(...v);if(!d)return null;return Math.round(Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/d)))*180/Math.PI);};
export function scaledVideoDimensions(width,height,maxDimension=720){
  const w=Number(width),h=Number(height),limit=Math.max(1,Number(maxDimension)||720);
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return {width:0,height:0};
  const scale=Math.min(1,limit/Math.max(w,h));
  return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
const roundPoint=p=>({x:Number(p.x.toFixed(4)),y:Number(p.y.toFixed(4)),z:Number((p.z||0).toFixed(4)),visibility:Number((p.visibility??p.presence??0).toFixed(3))});
function drawArrow(ctx,x1,y1,x2,y2,color,width=4){
  const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy);if(length<4)return;
  const head=Math.max(8,width*2.4),angle=Math.atan2(dy,dx);
  ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=width;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  ctx.beginPath();ctx.moveTo(x2,y2);ctx.lineTo(x2-head*Math.cos(angle-Math.PI/6),y2-head*Math.sin(angle-Math.PI/6));ctx.lineTo(x2-head*Math.cos(angle+Math.PI/6),y2-head*Math.sin(angle+Math.PI/6));ctx.closePath();ctx.fill();
}
export function getTargetedOverlaySpec(indicators=[],handedness='right'){
  const dominant=handedness==='left'?'left':'right',opposite=dominant==='left'?'right':'left';
  const side=(name,part)=>({shoulder:name==='left'?11:12,elbow:name==='left'?13:14,wrist:name==='left'?15:16,hip:name==='left'?23:24,knee:name==='left'?25:26,ankle:name==='left'?27:28})[part];
  const spec={segments:[],angleTriplets:[],highlightShoulderLine:false,highlightPelvisLine:false,highlightFeet:false,highlightTrunk:false,highlightPelvisPath:false,highlightElbowHeight:false,highlightWrist:false,wristSide:dominant,elbowHeightSide:dominant,labels:[]};
  const addArmSegments=name=>{const sh=side(name,'shoulder'),el=side(name,'elbow'),wr=side(name,'wrist');spec.segments.push([sh,el],[el,wr]);};
  const addArm=name=>{const sh=side(name,'shoulder'),el=side(name,'elbow'),wr=side(name,'wrist');addArmSegments(name);spec.angleTriplets.push({a:sh,b:el,c:wr,key:name==='left'?'left_elbow':'right_elbow'});};
  const addLeg=name=>{const hip=side(name,'hip'),knee=side(name,'knee'),ankle=side(name,'ankle');spec.segments.push([hip,knee],[knee,ankle]);spec.angleTriplets.push({a:hip,b:knee,c:ankle,key:name==='left'?'left_knee':'right_knee'});};
  for(const raw of Array.isArray(indicators)?indicators:[]){
    const value=String(raw||'').trim();if(!value)continue;
    if(/bras non dominant|bras libre/i.test(value)){addArmSegments(opposite);spec.labels.push(value);}
    else if(/hauteur du coude|position du coude/i.test(value)){addArmSegments(dominant);spec.highlightElbowHeight=/hauteur du coude/i.test(value);spec.labels.push(value);}
    else if(/poignet|wrist/i.test(value)){const wrist=side(dominant,'wrist'),elbow=side(dominant,'elbow');spec.segments.push([elbow,wrist]);spec.highlightWrist=true;spec.labels.push(value);}
    else if(/angle bras.tronc|angle du bras/i.test(value)){const sh=side(dominant,'shoulder'),hip=side(dominant,'hip'),el=side(dominant,'elbow');addArmSegments(dominant);spec.angleTriplets.push({a:hip,b:sh,c:el,key:dominant+'_arm_torso'});spec.labels.push(value);}
    else if(/\b(?:coude|angle du coude|flexion du coude|elbow angle)\b/i.test(value)){addArm(dominant);spec.labels.push(value);}
    else if(/\b(?:genou|jambes?|flexion des jambes|extension des jambes|knee)\b/i.test(value)){addLeg('left');addLeg('right');spec.labels.push(value);}
    else if(/orientation des épaules|rotation des épaules/i.test(value)){spec.highlightShoulderLine=true;spec.labels.push(value);}
    else if(/\b(?:bassin|rotation du bassin|pelvis)\b/i.test(value)){spec.highlightPelvisLine=true;spec.labels.push(value);}
    else if(/\b(?:appuis?|pieds?|placement des appuis|position d'attente|split.step|premier pas|équilibre|stance)\b/i.test(value)){spec.highlightFeet=true;spec.labels.push(value);}
    else if(/\b(?:tronc|position du tronc|inclinaison du tronc|posture)\b/i.test(value)){spec.highlightTrunk=true;spec.labels.push(value);}
    else if(/\b(?:replacement|déplacement latéral|déplacement|trajectoire)\b/i.test(value)){spec.highlightPelvisPath=true;spec.highlightFeet=true;spec.labels.push(value);}
  }
  return {...spec,labels:[...new Set(spec.labels)].slice(0,3)};
}
function drawTargetedOverlay(ctx,canvas,landmarks,previous,angles,spec){
  const px=p=>({x:p.x*canvas.width,y:p.y*canvas.height}),valid=ids=>ids.every(id=>(landmarks[id]?.visibility??0)>=.45);
  const width=Math.max(3,canvas.width/150);
  ctx.save();ctx.strokeStyle='#ffcf58';ctx.fillStyle='#ffcf58';ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';
  for(const [a,b] of spec.segments){if(!valid([a,b]))continue;const p=px(landmarks[a]),q=px(landmarks[b]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();[p,q].forEach(point=>{ctx.beginPath();ctx.arc(point.x,point.y,width*1.6,0,Math.PI*2);ctx.fill();});}
  if(spec.highlightElbowHeight){const shoulderId=spec.elbowHeightSide==='left'?11:12,elbowId=spec.elbowHeightSide==='left'?13:14;if(valid([shoulderId,elbowId])){const shoulder=px(landmarks[shoulderId]),elbow=px(landmarks[elbowId]);ctx.save();ctx.setLineDash([7,5]);ctx.strokeStyle='#55d6ff';ctx.lineWidth=Math.max(2,width*.7);ctx.beginPath();ctx.moveTo(shoulder.x,shoulder.y);ctx.lineTo(elbow.x,shoulder.y);ctx.lineTo(elbow.x,elbow.y);ctx.stroke();ctx.restore();}}
  if(spec.highlightWrist){const wristId=spec.wristSide==='left'?15:16;if(valid([wristId])){const wrist=px(landmarks[wristId]);ctx.save();ctx.strokeStyle='#55d6ff';ctx.lineWidth=Math.max(2,width);ctx.beginPath();ctx.arc(wrist.x,wrist.y,Math.max(9,canvas.width*.025),0,Math.PI*2);ctx.stroke();ctx.restore();}}
  for(const item of spec.angleTriplets){if(!valid([item.a,item.b,item.c]))continue;const a=px(landmarks[item.a]),b=px(landmarks[item.b]),c=px(landmarks[item.c]);const start=Math.atan2(a.y-b.y,a.x-b.x),end=Math.atan2(c.y-b.y,c.x-b.x);ctx.beginPath();ctx.arc(b.x,b.y,Math.max(13,canvas.width*.045),start,end,false);ctx.stroke();const value=angles[item.key];if(Number.isFinite(value)){ctx.font='bold 12px system-ui';ctx.fillText(Math.round(value)+'°',b.x+8,b.y-8);}}
  if(spec.highlightShoulderLine&&valid([11,12])){const a=px(landmarks[11]),b=px(landmarks[12]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  if(spec.highlightPelvisLine&&valid([23,24])){const a=px(landmarks[23]),b=px(landmarks[24]);ctx.setLineDash([8,5]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}
  if(spec.highlightFeet&&valid([27,28])){const a=px(landmarks[27]),b=px(landmarks[28]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();[a,b].forEach(point=>{ctx.beginPath();ctx.arc(point.x,point.y,width*2.2,0,Math.PI*2);ctx.stroke();});}
  if(spec.highlightTrunk&&valid([11,12,23,24])){const shoulder={x:(landmarks[11].x+landmarks[12].x)/2,y:(landmarks[11].y+landmarks[12].y)/2},hip={x:(landmarks[23].x+landmarks[24].x)/2,y:(landmarks[23].y+landmarks[24].y)/2};const a=px(shoulder),b=px(hip);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  if(spec.highlightPelvisPath&&previous&&valid([23,24])&&(previous[23]?.visibility??0)>=.45&&(previous[24]?.visibility??0)>=.45){const old={x:(previous[23].x+previous[24].x)/2,y:(previous[23].y+previous[24].y)/2},now={x:(landmarks[23].x+landmarks[24].x)/2,y:(landmarks[23].y+landmarks[24].y)/2},a=px(old),b=px(now);drawArrow(ctx,a.x,a.y,b.x,b.y,'#ffcf58',width);}
  if(spec.labels.length){ctx.font='bold 11px system-ui';const label='CIBLÉ : '+spec.labels.join(' · ').slice(0,54);ctx.fillStyle='rgba(4,15,28,.88)';ctx.fillRect(8,canvas.height-27,Math.min(canvas.width-16,canvas.width*.82),20);ctx.fillStyle='#ffcf58';ctx.fillText(label,14,canvas.height-13);}
  ctx.restore();
}

function drawOverlay(canvas,video,landmarks,previous=null,timestamp=0,angles={},targetIndicators=[],handedness='right'){
  const max=480,sourceWidth=video.videoWidth||video.width,sourceHeight=video.videoHeight||video.height,scale=Math.min(1,max/Math.max(sourceWidth,sourceHeight));
  canvas.width=Math.round(sourceWidth*scale);canvas.height=Math.round(sourceHeight*scale);
  const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0,canvas.width,canvas.height);
  const targetSpec=getTargetedOverlaySpec(targetIndicators,handedness);
  // Les flèches d’orientation des pieds n’apparaissent que si les appuis font partie des critères choisis.
  if(targetSpec.highlightFeet){
    [[27,31],[28,32]].forEach(([ankle,toe])=>{
      if(landmarks[ankle].visibility>.45&&landmarks[toe].visibility>.45){
        const a={x:landmarks[ankle].x*canvas.width,y:landmarks[ankle].y*canvas.height};
        const b={x:landmarks[toe].x*canvas.width,y:landmarks[toe].y*canvas.height};
        drawArrow(ctx,a.x,a.y,b.x,b.y,'#39c9ff',Math.max(2,canvas.width/300));
      }
    });
  }
  drawTargetedOverlay(ctx,canvas,landmarks,previous,angles,targetSpec);
  ctx.fillStyle='rgba(4,15,28,.88)';ctx.fillRect(8,8,Math.min(canvas.width-16,Math.max(125,canvas.width*.34)),24);
  ctx.fillStyle='#fff';ctx.font='bold 12px system-ui';ctx.fillText('Coach In · '+timestamp.toFixed(2)+' s',16,25);
  if(!targetSpec.labels.length){
    ctx.fillStyle='rgba(4,15,28,.88)';ctx.fillRect(8,canvas.height-27,Math.min(canvas.width-16,canvas.width*.82),20);
    ctx.fillStyle='#ffcf58';ctx.font='bold 11px system-ui';ctx.fillText('OBSERVATION MANUELLE · À VALIDER',14,canvas.height-13);
  }
  return canvas.toDataURL('image/jpeg',.42);
}
export async function analyzeVideoPose(file,{startSeconds=0,endSeconds=null,indicators=[],handedness='right',targetFps=50,enableObjectDetection=false,targetCandidateIndex=null,onTargetSelectionRequired=null}={}){
  let landmarker,objectDetector,video,objectUrl,analysisCanvas,objectDetectionError=null;
  try{
    const {mp,vision,source:runtimeSource}=await loadMediaPipeRuntime();
    const options={runningMode:'VIDEO',numPoses:4,minPoseDetectionConfidence:.45,minPosePresenceConfidence:.45,minTrackingConfidence:.45};
    // Safari/WebKit mobile can initialize WebGL successfully but return no pose landmarks on some devices. Prefer the stable WASM CPU path there; keep GPU-first elsewhere.
    const isWebKit=/AppleWebKit/i.test(navigator.userAgent)&&!/Chrome|Chromium|CriOS|Edg/i.test(navigator.userAgent);
    if(isWebKit){
      landmarker=await mp.PoseLandmarker.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL_URL,delegate:'CPU'}});
    }else{
      try{landmarker=await mp.PoseLandmarker.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL_URL,delegate:'GPU'}});}
      catch(_){landmarker=await mp.PoseLandmarker.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL_URL,delegate:'CPU'}});}
    }
    if(enableObjectDetection&&mp.ObjectDetector){
      const detectorOptions={runningMode:'VIDEO',scoreThreshold:.22,maxResults:10};
      try{
        objectDetector=await mp.ObjectDetector.createFromOptions(vision,{...detectorOptions,baseOptions:{modelAssetPath:OBJECT_MODEL_URL,delegate:'CPU'}});
      }catch(firstError){
        try{objectDetector=await mp.ObjectDetector.createFromOptions(vision,{...detectorOptions,baseOptions:{modelAssetPath:OBJECT_MODEL_URL,delegate:'GPU'}});}
        catch(secondError){objectDetectionError=secondError?.message||firstError?.message||'Détecteur local de balle indisponible.';}
      }
    }else if(enableObjectDetection)objectDetectionError='Cette version du moteur MediaPipe ne fournit pas ObjectDetector.';
    video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='metadata';objectUrl=URL.createObjectURL(file);
    await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error('Vidéo illisible pour la détection de pose.'));video.src=objectUrl;});
    const duration=validateVideoDuration(Number(video.duration));
    const analysisStart=Math.max(0,Math.min(duration,Number(startSeconds)||0));
    const requestedEnd=endSeconds===null||endSeconds===undefined||endSeconds===''?Math.min(duration,analysisStart+12):Number(endSeconds);
    const analysisEnd=Math.max(analysisStart,Math.min(duration,Number.isFinite(requestedEnd)?requestedEnd:Math.min(duration,analysisStart+12)));
    const analysisDuration=analysisEnd-analysisStart;
    if(analysisDuration<1)throw new Error('Choisis une séquence d’au moins 1 seconde.');
    if(analysisDuration>MAX_ANALYSIS_WINDOW_SECONDS)throw new Error('La fenêtre analysée ne peut pas dépasser 20 secondes.');
    const requestedTargetFps=Number(targetFps);
    const sampleCount=calculatePoseSampleCount(analysisDuration,requestedTargetFps);
    if(!sampleCount)throw new Error('Cadence d’analyse invalide. Choisis 20, 24, 30 ou 50 images par seconde.');
    const frames=[],objectDetectionFrames=[],canvas=document.createElement('canvas');analysisCanvas=document.createElement('canvas');const analysisContext=analysisCanvas.getContext('2d',{alpha:false,willReadFrequently:false});if(!analysisContext)throw new Error('Canvas indisponible pour l’analyse vidéo.');const dimensions=scaledVideoDimensions(video.videoWidth,video.videoHeight,720);analysisCanvas.width=dimensions.width;analysisCanvas.height=dimensions.height;let overlay=null,bestVisibility=0,lastTimestamp=0;
    const inferenceDurations=[],overlayBuckets=new Set();let inferenceStartedAt=0,poseContinuityState=null,poseIdentityState=null,activeTargetFps=requestedTargetFps,actualSampleCount=0,nextSampleSeconds=analysisStart;const analysisWallStartedAt=typeof performance!=='undefined'?performance.now():Date.now();
    while(nextSampleSeconds<analysisEnd&&actualSampleCount<MAX_SAMPLES){
      const seconds=nextSampleSeconds+.5/activeTargetFps;
      if(seconds>=analysisEnd)break;
      nextSampleSeconds=seconds+.5/activeTargetFps;
      await new Promise((resolve,reject)=>{video.onseeked=resolve;video.onerror=()=>reject(new Error('Impossible de parcourir la vidéo pour la détection de pose.'));video.currentTime=seconds;});
      analysisContext.clearRect(0,0,analysisCanvas.width,analysisCanvas.height);analysisContext.drawImage(video,0,0,analysisCanvas.width,analysisCanvas.height);
      const frameTimestamp=Math.max(lastTimestamp+1,Math.round(seconds*1000));lastTimestamp=frameTimestamp;
      inferenceStartedAt=typeof performance!=='undefined'?performance.now():Date.now();
      const result=landmarker.detectForVideo(analysisCanvas,frameTimestamp);
      let ballDetections=[];
      if(objectDetector){
        try{
          const objectResult=objectDetector.detectForVideo(analysisCanvas,frameTimestamp);
          ballDetections=(objectResult.detections||[]).flatMap(detection=>{
            const category=(detection.categories||[]).find(item=>/sports ball/i.test(String(item.categoryName||item.displayName||'')));
            const box=detection.boundingBox;
            if(!category||!box||!Number.isFinite(category.score)||category.score<.22)return [];
            const centerX=Number(box.originX)+Number(box.width)/2,centerY=Number(box.originY)+Number(box.height)/2;
            if(!Number.isFinite(centerX)||!Number.isFinite(centerY)||box.width<=0||box.height<=0)return [];
            return [{x:Number((centerX/analysisCanvas.width).toFixed(5)),y:Number((centerY/analysisCanvas.height).toFixed(5)),confidence:Number(category.score.toFixed(3)),bbox:{x:Number((box.originX/analysisCanvas.width).toFixed(5)),y:Number((box.originY/analysisCanvas.height).toFixed(5)),width:Number((box.width/analysisCanvas.width).toFixed(5)),height:Number((box.height/analysisCanvas.height).toFixed(5))}}];
          });
        }catch(error){objectDetectionError=error?.message||'Erreur du détecteur local de balle.';try{objectDetector.close();}catch{}objectDetector=null;}
      }
      objectDetectionFrames.push({timestamp_ms:frameTimestamp,detections:ballDetections});
      inferenceDurations.push(Math.max(0,(typeof performance!=='undefined'?performance.now():Date.now())-inferenceStartedAt));
      actualSampleCount+=1;
      if(inferenceDurations.length>=8&&inferenceDurations.length%8===0){
        const recentInferenceDurations=inferenceDurations.slice(-8);
        activeTargetFps=updateAdaptivePoseSamplingRate(activeTargetFps,requestedTargetFps,recentInferenceDurations);
      }
      let association=selectLockedPoseCandidate(result.landmarks||[],poseIdentityState,frameTimestamp,poseIdentityState?null:targetCandidateIndex);
      if(!poseIdentityState&&association.status==='selection_required'&&typeof onTargetSelectionRequired==='function'){
        const candidateIndices=(association.diagnostics.candidates||[]).map(candidate=>candidate.index);
        const selectedIndex=await onTargetSelectionRequired({
          timestamp_seconds:Number(seconds.toFixed(3)),
          frame_data_url:analysisCanvas.toDataURL('image/jpeg',.72),
          candidates:candidateIndices.map(index=>({index,landmarks:result.landmarks[index]}))
        });
        if(!Number.isInteger(selectedIndex))throw new Error('Sélection du joueur annulée. Aucune analyse biomécanique n’a été produite.');
        association=selectLockedPoseCandidate(result.landmarks,null,frameTimestamp,selectedIndex);
        if(association.status!=='selected')throw new Error('Le joueur sélectionné n’est plus détecté sur cette image. Relance la sélection sur une séquence où il est visible.');
      }
      poseIdentityState=association.state;
      if(!association.landmarks){poseContinuityState={status:'lost',reacquire_count:0,timestamp_ms:frameTimestamp,smoothed_landmarks:null};frames.push({timestamp:Number(seconds.toFixed(3)),visibility:0,tracking_confidence:0,landmarks:[],joint_angles:{},biomechanical_overlay:null,frame_metrics:null,foot_spacing_image_ratio:null,overlay_data_url:null,tracking_status:classifyPoseIdentityTrackingStatus(association.status)||'low_visibility',body_reference:null,tracking_diagnostics:{identity_status:association.status,...association.diagnostics}});continue;}
      const rawLandmarks=association.landmarks.map(roundPoint);const continuity=updatePoseContinuity(rawLandmarks,poseContinuityState,frameTimestamp);poseContinuityState=continuity.state;const landmarks=continuity.landmarks,visible=continuity.confidence,landmarkVisibilityRatio=continuity.diagnostics.visible_landmarks/33;const jointTracking=classifyPoseJointTracking(landmarks);
      const poseIsTracked=continuity.status==='tracked';
      const leftKnee=poseIsTracked?calculateAngle2D(landmarks[23],landmarks[25],landmarks[27]):null,rightKnee=poseIsTracked?calculateAngle2D(landmarks[24],landmarks[26],landmarks[28]):null;
      const leftElbow=poseIsTracked?calculateAngle2D(landmarks[11],landmarks[13],landmarks[15]):null,rightElbow=poseIsTracked?calculateAngle2D(landmarks[12],landmarks[14],landmarks[16]):null;
      const leftHip=poseIsTracked?calculateAngle2D(landmarks[11],landmarks[23],landmarks[25]):null,rightHip=poseIsTracked?calculateAngle2D(landmarks[12],landmarks[24],landmarks[26]):null;
      // Angle bras-tronc au niveau de l'épaule et ouverture des jambes depuis le bassin.
      const leftArmTorso=poseIsTracked?calculateAngle2D(landmarks[23],landmarks[11],landmarks[13]):null,rightArmTorso=poseIsTracked?calculateAngle2D(landmarks[24],landmarks[12],landmarks[14]):null;
      const hipCenter=poseIsTracked?{x:(landmarks[23].x+landmarks[24].x)/2,y:(landmarks[23].y+landmarks[24].y)/2}:null;
      const legSpread=poseIsTracked?calculateAngle2D(landmarks[27],{...hipCenter,visibility:Math.min(landmarks[23].visibility,landmarks[24].visibility)},landmarks[28]):null;
      const footSpacing=poseIsTracked?Number(Math.abs(landmarks[27].x-landmarks[28].x).toFixed(3)):null;
      const jointAngles={left_knee:leftKnee,right_knee:rightKnee,left_elbow:leftElbow,right_elbow:rightElbow,left_hip:leftHip,right_hip:rightHip,left_arm_torso:leftArmTorso,right_arm_torso:rightArmTorso,leg_spread:legSpread};
      const frameMetrics=poseIsTracked?calculateFrameMetrics(landmarks):null;
      const previous=frames.length&&frames[frames.length-1].tracking_status==='tracked'?frames[frames.length-1].landmarks:null;
      const overlayBucket=Math.min(MAX_OVERLAYS-1,Math.floor(((seconds-analysisStart)/analysisDuration)*MAX_OVERLAYS));const frameOverlay=!overlayBuckets.has(overlayBucket)&&continuity.status==='tracked'&&shouldRenderPoseOverlay(visible)?drawOverlay(canvas,analysisCanvas,landmarks,previous,seconds,jointAngles,indicators,handedness):null;if(frameOverlay)overlayBuckets.add(overlayBucket);
      frames.push({timestamp:Number(seconds.toFixed(3)),visibility:Number(landmarkVisibilityRatio.toFixed(2)),tracking_confidence:Number(visible.toFixed(2)),landmarks,joint_angles:jointAngles,biomechanical_overlay:poseIsTracked?buildBiomechanicalOverlay(landmarks,jointAngles):null,frame_metrics:frameMetrics,foot_spacing_image_ratio:footSpacing,overlay_data_url:frameOverlay,tracking_status:continuity.status==='tracked'?'tracked':continuity.status==='uncertain'?'low_visibility':'lost',joint_tracking:jointTracking,body_reference:continuity.body_reference,tracking_diagnostics:{...continuity.diagnostics,identity_status:association.status,...association.diagnostics}});
      if(frameOverlay&&visible>bestVisibility&&visible>.48){bestVisibility=visible;overlay=frameOverlay;}
    }
    if(!frames.length)return {available:false,reason:'Aucune silhouette complète détectée de façon exploitable.'};
    const analysisWallSeconds=Math.max(.001,((typeof performance!=='undefined'?performance.now():Date.now())-analysisWallStartedAt)/1000);
    const ballTracking=objectDetector||objectDetectionFrames.some(frame=>frame.detections.length)?trackDetectedObjectCandidates(objectDetectionFrames):{status:'not_available',object_type:'ball',observations:[],tracked_frames:0,method:'mediapipe_local_object_detector',explanation:objectDetectionError||'Détecteur local non disponible.'};
    const trackingCoverage=summarizePoseTrackingCoverage(frames,analysisDuration,analysisStart);const trackedSamples=frames.filter(frame=>frame.tracking_status==='tracked').length;const lowVisibilitySamples=frames.filter(frame=>frame.tracking_status==='low_visibility').length;const lostSamples=frames.filter(frame=>frame.tracking_status==='lost'||frame.tracking_status==='identity_lost').length;const identityUncertainSamples=frames.filter(frame=>frame.tracking_status==='identity_uncertain').length;const occludedSamples=frames.filter(frame=>frame.tracking_status==='occluded').length;const targetSelectionSamples=frames.filter(frame=>frame.tracking_status==='selection_required').length;return {available:true,model:'MediaPipe Pose Landmarker Lite · '+runtimeSource,frames,overlay_data_url:overlay,object_detection:{available:Boolean(objectDetector||ballTracking.tracked_frames),model:objectDetector||ballTracking.tracked_frames?'EfficientDet Lite0 INT8 · inférence locale':'indisponible',ball:ballTracking,error:objectDetectionError},summary:{frames_detected:trackedSamples,samples_with_pose:frames.filter(frame=>Array.isArray(frame.landmarks)&&frame.landmarks.length>=33).length,samples_tracked:trackedSamples,samples_low_visibility:lowVisibilitySamples,samples_lost:lostSamples,samples_identity_uncertain:identityUncertainSamples,samples_occluded:occludedSamples,samples_target_selection_required:targetSelectionSamples,actual_detection_rate_hz:Number((trackedSamples/analysisDuration).toFixed(2)),tracking_coverage:trackingCoverage,target_selection_required:frames.some(frame=>frame.tracking_diagnostics?.identity_status==='selection_required'),target_candidate_index:frames.find(frame=>frame.tracking_diagnostics?.selection_source==='explicit')?.tracking_diagnostics?.selected_index??null,samples_requested:sampleCount,samples_processed:actualSampleCount,actual_sample_rate_hz:Number((actualSampleCount/analysisDuration).toFixed(2)),effective_target_sample_rate_hz:activeTargetFps,sampling_fallback:activeTargetFps!==requestedTargetFps,analysis_start_seconds:Number(analysisStart.toFixed(2)),analysis_end_seconds:Number(analysisEnd.toFixed(2)),analysis_duration_seconds:Number(analysisDuration.toFixed(2)),requested_sample_rate_hz:Number((sampleCount/analysisDuration).toFixed(2)),target_sample_rate_hz:requestedTargetFps,processing_wall_seconds:Number(analysisWallSeconds.toFixed(2)),processing_throughput_fps:Number((actualSampleCount/analysisWallSeconds).toFixed(2)),inference_ms_p50:Number([...inferenceDurations].sort((a,b)=>a-b)[Math.floor(inferenceDurations.length*.5)]?.toFixed(2)||0),inference_ms_p95:Number([...inferenceDurations].sort((a,b)=>a-b)[Math.min(inferenceDurations.length-1,Math.floor(inferenceDurations.length*.95))]?.toFixed(2)||0),annotated_images:frames.filter(f=>Boolean(f.overlay_data_url)).length,metrics:summarizeFrameMetrics(frames),mean_visibility:Number((frames.reduce((s,f)=>s+f.visibility,0)/frames.length).toFixed(2)),mean_tracking_confidence:Number((frames.reduce((s,f)=>s+Number(f.tracking_confidence||0),0)/frames.length).toFixed(2)),best_frame_timestamp:frames.reduce((best,f)=>f.visibility>best.visibility?f:best,frames[0]).timestamp,measurements_note:actualSampleCount+' images ont été analysées sur '+analysisDuration.toFixed(1)+' s ; cadence demandée '+requestedTargetFps+' i/s, cadence effective '+activeTargetFps+' i/s'+(activeTargetFps!==requestedTargetFps?' après adaptation automatique pour préserver la stabilité':'')+' (plafond '+MAX_SAMPLES+') ; cette cadence ne garantit pas une détection continue ; le débit de traitement est mesuré séparément ; jusqu’à 8 images sont annotées. Angles bras-tronc, coude et ouverture des jambes estimés en 2D image. Flèches cyan : orientation des pieds ; flèches orange : déplacement apparent des chevilles entre images, indicateur de mouvement et non mesure de force.'}};
  }catch(error){return {available:false,reason:error?.message||'Détection de pose indisponible.'};}
  finally{try{landmarker?.close();}catch{}try{objectDetector?.close();}catch{}if(objectUrl)URL.revokeObjectURL(objectUrl);if(video){video.removeAttribute('src');video.load();}if(analysisCanvas){analysisCanvas.width=0;analysisCanvas.height=0;}}
}

/**
 * Retourne uniquement les images-clés réellement annotées, dans l'ordre temporel.
 * Les échantillons sans image restent disponibles pour les mesures mais ne polluent pas la galerie.
 */
export function selectAnnotatedPoseKeyframes(frames,max=8){
  if(!Array.isArray(frames))return [];
  const limit=Math.max(0,Math.min(8,Math.floor(Number(max)||0)));
  return frames
    .filter(frame=>Number.isFinite(frame?.timestamp)&&frame.timestamp>=0&&typeof frame?.overlay_data_url==='string'&&/^data:image\/jpeg;base64,/.test(frame.overlay_data_url))
    .sort((a,b)=>a.timestamp-b.timestamp)
    .slice(0,limit);
}

/** Choisit la meilleure image déjà annotée, sans confondre visibilité et présence d'une image exportée. */
export function selectBestAnnotatedPoseFrame(frames){
  if(!Array.isArray(frames))return null;
  return frames.reduce((best,frame)=>{
    const validImage=typeof frame?.overlay_data_url==='string'&&/^data:image\/jpeg;base64,/.test(frame.overlay_data_url);
    if(!validImage||!Number.isFinite(frame?.visibility))return best;
    return !best||frame.visibility>best.visibility?frame:best;
  },null);
}

/**
 * Sélectionne les images annotées les plus informatives pour le critère du coach.
 * Les images doivent déjà contenir une annotation réelle ; aucun frame manquant n'est fabriqué.
 * Les scores servent uniquement à ordonner une revue visuelle, pas à valider un geste.
 */
export function selectTargetedPoseKeyframes(frames, indicators = [], max = 8, handedness = 'right') {
  if (!Array.isArray(frames)) return [];
  const limit = Math.max(0, Math.min(8, Math.floor(Number(max) || 0)));
  if (!limit) return [];
  const labels = [...new Set((Array.isArray(indicators) ? indicators : [])
    .map(value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
    .filter(Boolean))];
  if (!labels.length) return [];
  const side = handedness === 'left' ? 'left' : 'right';
  const annotated = frames.filter(frame =>
    frame?.tracking_status === 'tracked' &&
    Number.isFinite(frame?.timestamp) &&
    typeof frame?.overlay_data_url === 'string' &&
    /^data:image\/jpeg;base64,/.test(frame.overlay_data_url)
  );

  const metricFor = (frame, label) => {
    const m = frame.frame_metrics || {}, angles = frame.joint_angles || {}, values = [];
    if (/hauteur du coude|elbow height/.test(label)) values.push(m[side + '_elbow_height_relative_to_shoulder_ratio']);
    else if (/angle du coude|flexion du coude|elbow angle|^coude$/.test(label)) values.push(angles[side + '_elbow'], m[side + '_elbow_interior_angle_deg']);
    else if (/position du coude|coude|elbow position/.test(label)) return null;
    else if (/angle bras.tronc|angle du bras|arm torso/.test(label)) values.push(angles[side + '_arm_torso']);
    else if (/genou|jambe|knee|flexion des jambes|extension des jambes/.test(label)) values.push(angles.left_knee, angles.right_knee, m.left_knee_flexion_proxy_deg, m.right_knee_flexion_proxy_deg);
    else if (/tronc|posture|inclinaison/.test(label)) values.push(m.trunk_lean_from_vertical_deg);
    else if (/appui|pied|placement des pieds|foot|stance|ecartement/.test(label)) values.push(frame.foot_spacing_image_ratio, m.foot_spacing_image_ratio, m.stance_width_to_body_height_ratio);
    const valid = values.filter(value => typeof value === 'number' && Number.isFinite(value));
    return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
  };

  const landmarkIndicesFor = label => {
    const focusSide = /bras non dominant|bras libre/.test(label)
      ? (side === 'left' ? 'right' : 'left')
      : side;
    if (/raquette|lancer|contact|balle/.test(label)) return [];
    if (/angle bras.tronc|angle du bras|arm torso/.test(label)) return focusSide === 'left' ? [11, 13, 15, 23] : [12, 14, 16, 24];
    if (/poignet|wrist/.test(label)) return focusSide === 'left' ? [13, 15] : [14, 16];
    if (/coude|bras/.test(label)) return focusSide === 'left' ? [11, 13, 15] : [12, 14, 16];
    if (/genou|jambe|knee|flexion des jambes|extension des jambes/.test(label)) return [23, 24, 25, 26, 27, 28];
    if (/appui|pied|foot|stance|ecartement|equilibre|split.step|premier pas|position d'attente/.test(label)) return [23, 24, 25, 26, 27, 28, 31, 32];
    if (/tronc|posture|inclinaison|epaule|shoulder/.test(label)) return [11, 12, 23, 24];
    if (/bassin|pelvis|replacement|deplacement|trajectoire/.test(label)) return [23, 24, 25, 26];
    return [];
  };
  const visibilityFor = (frame, label) => {
    const indices = landmarkIndicesFor(label);
    if (!indices.length) return null;
    const values = indices.map(index => frame?.landmarks?.[index]?.visibility)
      .filter(value => typeof value === 'number' && Number.isFinite(value) && value >= 0.45);
    if (values.length < Math.min(2, indices.length)) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };

  // Normalize each requested criterion independently so an angle in degrees
  // cannot dominate a height ratio or a criterion that needs visual review.
  const criterionScores = labels.map(label => {
    const measured = annotated.map(frame => metricFor(frame, label));
    const hasMetric = measured.some(value => value !== null && Number.isFinite(value));
    // Rank measured frames by the requested criterion itself. Distance from the
    // median can select unrelated low-valued frames and hide the most expressive
    // posture (e.g. maximum elbow extension or knee flexion).
    const isArmTorsoAngle = /angle bras.tronc|angle du bras|arm torso/.test(label);
    const raw = hasMetric
      ? measured.map(value => value === null ? null : (isArmTorsoAngle ? Math.abs(value - 90) : value))
      : annotated.map(frame => visibilityFor(frame, label));
    const valid = raw.filter(value => value !== null && Number.isFinite(value));
    if (!valid.length) return raw.map(() => null);
    const minimum = Math.min(...valid), maximum = Math.max(...valid);
    return raw.map(value => value === null || !Number.isFinite(value)
      ? null
      : maximum > minimum ? (value - minimum) / (maximum - minimum) : 1);
  });

  const ranked = annotated.map((frame, index) => {
    const scores = criterionScores.map(values => values[index]).filter(value => value !== null && Number.isFinite(value));
    return { frame, index, score: scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null };
  }).filter(item => item.score !== null);
  if (!ranked.length) return [];
  const byScore = (a, b) => b.score - a.score || a.index - b.index;
  const chosen = [];

  // Cover the beginning, middle and end of the clip when three moments are
  // requested. Unsupported criteria use only relevant landmark visibility;
  // no unrelated measurement is substituted and no defect is fabricated.
  if (limit === 3 && ranked.length >= 3) {
    const first = Math.min(...ranked.map(item => item.frame.timestamp));
    const last = Math.max(...ranked.map(item => item.frame.timestamp));
    const duration = last - first;
    if (duration > 0) {
      for (let third = 0; third < 3; third += 1) {
        const lower = first + duration * third / 3;
        const upper = first + duration * (third + 1) / 3;
        const candidates = ranked.filter(item =>
          item.frame.timestamp >= lower &&
          (third === 2 ? item.frame.timestamp <= upper : item.frame.timestamp < upper)
        ).sort(byScore);
        const candidate = candidates.find(item =>
          chosen.every(other => Math.abs(other.frame.timestamp - item.frame.timestamp) >= 0.25)
        );
        if (candidate) chosen.push(candidate);
      }
    }
  }

  for (const item of [...ranked].sort(byScore)) {
    if (chosen.length >= limit) break;
    if (!chosen.includes(item) && chosen.every(other => Math.abs(other.frame.timestamp - item.frame.timestamp) >= 0.25)) chosen.push(item);
  }
  return chosen.slice(0, limit).map(item => item.frame).sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * Associe les images clés aux trois fenêtres temporelles du geste.
 * Ces fenêtres sont des repères de navigation, pas une reconnaissance biomécanique des phases.
 */
export function segmentTargetedKeyframesByKinematics(frames, { handedness = 'right', startSeconds = null, endSeconds = null } = {}) {
  const empty = { available:false, method:'landmark_kinematics_peak_velocity', phases:[], impact_detection:'not_detected', coach_validation_required:true };
  const observedFrames = Array.isArray(frames) ? frames.map((frame, sourceIndex) => ({ frame, sourceIndex })).filter(item =>
    item.frame?.tracking_status === 'tracked' && Number.isFinite(item.frame?.timestamp)
  ) : [];
  // Never bridge a lost/uncertain frame by treating later observations as adjacent.
  let trackedRun = [];
  let currentRun = [];
  for (const item of observedFrames) {
    if (currentRun.length && item.sourceIndex !== currentRun[currentRun.length - 1].sourceIndex + 1) {
      if (currentRun.length > trackedRun.length) trackedRun = currentRun;
      currentRun = [];
    }
    currentRun.push(item);
  }
  if (currentRun.length > trackedRun.length) trackedRun = currentRun;
  const trackedFrames = trackedRun.map(item => item.frame);
  if (trackedFrames.length < 8) return { ...empty, note:'Au moins huit images consécutives avec une identité et une pose suivies de façon fiable sont nécessaires pour estimer les variations cinématiques.' };
  const dominantWrist = handedness === 'left' ? 15 : 16;
  const dominantShoulder = handedness === 'left' ? 11 : 12;
  const dominantElbow = handedness === 'left' ? 13 : 14;
  const point = (frame,id) => {
    const p = frame?.landmarks?.[id];
    return p && (p.visibility ?? 0) >= .55 && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  };
  const rows = trackedFrames.map((frame,index) => {
    const wrist=point(frame,dominantWrist), shoulder=point(frame,dominantShoulder), elbow=point(frame,dominantElbow);
    const previous=trackedFrames[index-1], priorWrist=previous?point(previous,dominantWrist):null;
    const dt=previous?Number(frame.timestamp)-Number(previous.timestamp):null;
    const speed=wrist&&priorWrist&&Number.isFinite(dt)&&dt>0&&dt<=.5?Math.hypot(wrist.x-priorWrist.x,wrist.y-priorWrist.y)/dt:null;
    const elbowAngle=wrist&&shoulder&&elbow?calculateAngle2D(shoulder,elbow,wrist):null;
    const knees=['left','right'].map(side=>frame?.frame_metrics?.[side+'_knee_flexion_proxy_deg']).filter(Number.isFinite);
    return { index,timestamp:Number(frame.timestamp),visibility:Number(frame.visibility)||0,speed,elbowAngle,kneeFlexion:knees.length?knees.reduce((a,b)=>a+b,0)/knees.length:null };
  }).filter(row=>Number.isFinite(row.timestamp));
  const usable=rows.filter(row=>Number.isFinite(row.speed));
  if(usable.length<Math.max(5,Math.ceil(trackedFrames.length*.45))) return { ...empty, note:'Visibilité ou continuité temporelle insuffisante du poignet dominant ; aucune phase cinématique proposée.' };
  const smoothed=usable.map((row,i)=>({...row,speed:usable.slice(Math.max(0,i-1),Math.min(usable.length,i+2)).reduce((sum,item)=>sum+item.speed,0)/usable.slice(Math.max(0,i-1),Math.min(usable.length,i+2)).length}));
  const peak=smoothed.reduce((best,row)=>row.speed>best.speed?row:best,smoothed[0]);
  const first=rows[0].timestamp,last=rows[rows.length-1].timestamp;
  if(!(last>first)) return { ...empty, note:'Horodatages invalides ou non croissants.' };
  const peakIndex=peak.index, peakTime=peak.timestamp;
  const before=rows.filter(row=>row.index<peakIndex), after=rows.filter(row=>row.index>peakIndex);
  const meanMetric=(items,key)=>{const values=items.map(row=>row[key]).filter(Number.isFinite);return values.length?Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2)):null;};
  const phases=[
    {id:'pre_peak_motion',label:'Pré-pic de mouvement',start_seconds:first,end_seconds:peakTime,keyframe_timestamps:before.map(r=>r.timestamp),keyframe_count:before.length,indicators:{mean_elbow_angle_deg:meanMetric(before,'elbowAngle'),mean_knee_flexion_proxy_deg:meanMetric(before,'kneeFlexion')}},
    {id:'peak_wrist_motion',label:'Pic de vitesse apparente du poignet',start_seconds:peakTime,end_seconds:peakTime,keyframe_timestamps:[peakTime],keyframe_count:1,indicators:{wrist_speed_image_ratio_per_second:Number(peak.speed.toFixed(3)),elbow_angle_deg:peak.elbowAngle,knee_flexion_proxy_deg:peak.kneeFlexion}},
    {id:'post_peak_motion',label:'Après le pic de mouvement',start_seconds:peakTime,end_seconds:last,keyframe_timestamps:after.map(r=>r.timestamp),keyframe_count:after.length,indicators:{mean_elbow_angle_deg:meanMetric(after,'elbowAngle'),mean_knee_flexion_proxy_deg:meanMetric(after,'kneeFlexion')}}
  ];
  return {available:true,method:'landmark_kinematics_peak_velocity',phases,peak_wrist_motion_seconds:peakTime,usable_wrist_speed_samples:usable.length,total_pose_frames:frames.length,confidence:'indicative',evidence_status:'kinematic_candidate_only',impact_detection:'not_detected',coach_validation_required:true,limitations:['La vitesse est calculée dans le plan de l’image, sans calibration spatiale.','Le pic du poignet ne prouve pas l’accélération de la raquette ni le contact.','Les phases ne sont pas assimilées automatiquement aux phases techniques du geste.','Les angles 2D dépendent de la perspective et de la visibilité des articulations.'],note:'Segmentation candidate fondée sur le pic de vitesse apparente du poignet dominant et des mesures articulaires disponibles. Validation obligatoire par le coach.'};
}

export function segmentTargetedKeyframesByTime(keyframes, startSeconds, endSeconds) {
  if (!Array.isArray(keyframes)) return { available: false, phases: [], note: 'Aucune image clé disponible.' };
  const start = Number(startSeconds), end = Number(endSeconds);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    return { available: false, phases: [], note: 'Fenêtre temporelle invalide.' };
  }
  const labels = [
    { id: 'early_sequence', label: 'Début de séquence', index: 0 },
    { id: 'middle_sequence', label: 'Milieu de séquence', index: 1 },
    { id: 'late_sequence', label: 'Fin de séquence', index: 2 },
  ];
  const duration = end - start;
  const phases = labels.map((phase, index) => {
    const phaseStart = start + duration * index / 3;
    const phaseEnd = start + duration * (index + 1) / 3;
    const selected = keyframes.filter(frame => Number.isFinite(frame?.timestamp) &&
      frame.timestamp >= phaseStart && (index === 2 ? frame.timestamp <= phaseEnd : frame.timestamp < phaseEnd));
    return {
      id: phase.id,
      label: phase.label,
      start_seconds: Number(phaseStart.toFixed(3)),
      end_seconds: Number(phaseEnd.toFixed(3)),
      keyframe_timestamps: selected.map(frame => Number(frame.timestamp.toFixed(3))),
      keyframe_count: selected.length,
      confidence: 'faible',
      basis: 'Découpage temporel en tiers égaux ; ne prouve ni la préparation, ni l’accélération, ni le contact.',
    };
  });
  return {
    available: phases.some(phase => phase.keyframe_count > 0),
    method: 'equal_temporal_thirds',
    phases,
    impact_detection: 'not_detected',
    coach_validation_required: true,
    note: 'Repères de navigation temporelle uniquement. Les phases biomécaniques réelles et le contact balle-raquette ne sont pas détectés.',
  };
}
