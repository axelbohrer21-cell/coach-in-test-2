import { resolveVideoTechniqueFocus } from './video-technique-focus.js';

// Le moteur, le runtime WASM et le modèle sont servis par le domaine Coach In.
const MEDIAPIPE_RUNTIME_URL='/vendor/mediapipe/vision_bundle.mjs';
const MEDIAPIPE_WASM_URL='/vendor/mediapipe/wasm';
const MODEL_URL='/vendor/mediapipe/pose_landmarker_lite.task';
const MIN_SAMPLES=10,MAX_SAMPLES=120,SAMPLES_PER_SECOND=10,MAX_OVERLAYS=8,MAX_ANALYSIS_WINDOW_SECONDS=15;
const DEFAULT_RUNTIME_TIMEOUT_MS=20000,DEFAULT_MODEL_TIMEOUT_MS=45000,DEFAULT_SEEK_TIMEOUT_MS=12000;
function withTimeout(promise,timeoutMs,message){
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_,reject)=>{
      timer=setTimeout(()=>{
        const error=new Error(message);
        error.code='VIDEO_ANALYSIS_TIMEOUT';
        reject(error);
      },timeoutMs);
    })
  ]).finally(()=>clearTimeout(timer));
}
function reportProgress(callback,stage,percent,message){
  try{callback?.({stage,percent:Math.max(0,Math.min(100,Math.round(percent))),message});}catch{}
}
/** Attend un seeked Safari de façon bornée et nettoie toujours ses écouteurs. */
export function waitForVideoSeek(video,seconds,timeoutMs=DEFAULT_SEEK_TIMEOUT_MS){
  return new Promise((resolve,reject)=>{
    let settled=false,timer;
    const cleanup=()=>{
      if(timer)clearTimeout(timer);
      video.removeEventListener('seeked',onSeeked);
      video.removeEventListener('error',onError);
    };
    const finish=(callback,value)=>{
      if(settled)return;
      settled=true;cleanup();callback(value);
    };
    const onSeeked=()=>finish(resolve);
    const onError=()=>finish(reject,new Error('Safari ne parvient plus à parcourir cette vidéo. Essaie une copie MP4 ou MOV enregistrée localement dans Photos.'));
    video.addEventListener('seeked',onSeeked);
    video.addEventListener('error',onError);
    timer=setTimeout(()=>finish(reject,new Error('Safari ne répond pas pendant la lecture de la vidéo. Réessaie avec une séquence plus courte ou une vidéo MP4 enregistrée dans Photos.')),timeoutMs);
    try{
      if(video.readyState>=2&&Math.abs(Number(video.currentTime)-seconds)<.02)finish(resolve);
      else video.currentTime=seconds;
    }catch(error){finish(reject,error);}
  });
}

export function calculatePoseSampleCount(durationSeconds){
  const duration=Number(durationSeconds);
  if(!Number.isFinite(duration)||duration<1)return 0;
  return Math.max(MIN_SAMPLES,Math.min(MAX_SAMPLES,Math.floor(duration*SAMPLES_PER_SECOND)));
}
const overlayIndices=count=>new Set(Array.from({length:Math.min(MAX_OVERLAYS,count)},(_,i)=>Math.round(i*(count-1)/(Math.min(MAX_OVERLAYS,count)-1||1))));
const midpoint=(a,b)=>a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,visibility:Math.min(a.visibility??0,b.visibility??0)}:null;
const lineTilt=(a,b)=>a&&b&&Math.min(a.visibility??0,b.visibility??0)>=.45?Number((Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI).toFixed(1)):null;
const verticalLean=(top,bottom)=>top&&bottom&&Math.min(top.visibility??0,bottom.visibility??0)>=.45?Number((Math.atan2(top.x-bottom.x,bottom.y-top.y)*180/Math.PI).toFixed(1)):null;
const angleDifference=(a,b)=>a===null||b===null?null:Number((((a-b+90)%180+180)%180-90).toFixed(1));
export function calculateFrameMetrics(landmarks){
  if(!Array.isArray(landmarks)||landmarks.length<33)return null;
  const shoulders=midpoint(landmarks[11],landmarks[12]),hips=midpoint(landmarks[23],landmarks[24]),ankles=midpoint(landmarks[27],landmarks[28]);
  const shoulderTilt=lineTilt(landmarks[11],landmarks[12]),pelvisTilt=lineTilt(landmarks[23],landmarks[24]);
  const bodyHeight=shoulders&&ankles&&Math.hypot(shoulders.x-ankles.x,shoulders.y-ankles.y);
  const visible=(...ids)=>ids.every(i=>(landmarks[i]?.visibility??0)>=.45);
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
    stance_width_to_body_height_ratio:bodyHeight&&bodyHeight>.001&&visible(27,28)?Number((Math.abs(landmarks[27].x-landmarks[28].x)/bodyHeight).toFixed(3)):null,
    body_center_x:hips&&hips.visibility>=.45?Number(hips.x.toFixed(4)):null,
    body_center_y:hips&&hips.visibility>=.45?Number(hips.y.toFixed(4)):null,
    camera_plane_note:'Indicateurs géométriques 2D dépendants du cadrage ; ils ne mesurent ni la rotation 3D ni la qualité technique à eux seuls.'
  };
}
export function summarizeFrameMetrics(frames){
  const keys=['shoulder_tilt_deg','pelvis_tilt_deg','shoulder_pelvis_tilt_difference_deg','trunk_lean_from_vertical_deg','left_knee_flexion_proxy_deg','right_knee_flexion_proxy_deg','left_elbow_interior_angle_deg','right_elbow_interior_angle_deg','stance_width_to_body_height_ratio'];
  const metrics={};
  for(const key of keys){
    const values=frames.map(f=>f.frame_metrics?.[key]).filter(v=>typeof v==='number'&&Number.isFinite(v)).sort((a,b)=>a-b);
    if(values.length)metrics[key]={mean:Number((values.reduce((s,v)=>s+v,0)/values.length).toFixed(2)),min:values[0],max:values[values.length-1],median:Number(values[Math.floor(values.length/2)].toFixed(2)),valid_samples:values.length};
  }
  const centers=frames.map(f=>f.frame_metrics).filter(m=>typeof m?.body_center_x==='number'&&typeof m?.body_center_y==='number');
  if(centers.length>1){
    const path=centers.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.body_center_x-centers[i].body_center_x,p.body_center_y-centers[i].body_center_y),0);
    metrics.body_center_path_image_ratio={total:Number(path.toFixed(4)),valid_samples:centers.length,note:'Déplacement apparent du centre du bassin dans l’image, non vitesse réelle.'};
  }
  return metrics;
}
async function loadMediaPipeRuntime(timeoutMs=DEFAULT_RUNTIME_TIMEOUT_MS){
  const mp=await withTimeout(
    import(/* @vite-ignore */ MEDIAPIPE_RUNTIME_URL),
    timeoutMs,
    'Le moteur vidéo local ne répond pas. Actualise Coach In puis réessaie.'
  );
  if(!mp?.FilesetResolver||!mp?.PoseLandmarker)throw new Error('Le moteur vidéo local est incomplet. Actualise Coach In puis réessaie.');
  const vision=await withTimeout(
    mp.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL),
    timeoutMs,
    'Le runtime WASM local ne répond pas. Actualise Coach In puis réessaie.'
  );
  return {mp,vision,source:'Coach In · local'};
}
const CONNECTIONS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[27,31],[28,30],[28,32],[15,17],[15,19],[16,18],[16,20]];
export const calculateAngle2D=(a,b,c)=>{if(!a||!b||!c||[a,b,c].some(p=>(p.visibility??1)<.35))return null;const u=[a.x-b.x,a.y-b.y],v=[c.x-b.x,c.y-b.y],d=Math.hypot(...u)*Math.hypot(...v);if(!d)return null;return Math.round(Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/d)))*180/Math.PI);};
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
function drawOverlay(canvas,video,landmarks,previous=null,timestamp=0,angles={},focus=null){
  const max=480,sourceWidth=video.videoWidth||video.width,sourceHeight=video.videoHeight||video.height,scale=Math.min(1,max/Math.max(sourceWidth,sourceHeight));
  canvas.width=Math.round(sourceWidth*scale);canvas.height=Math.round(sourceHeight*scale);
  const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0,canvas.width,canvas.height);
  const px=p=>({x:p.x*canvas.width,y:p.y*canvas.height});
  ctx.lineWidth=Math.max(2,canvas.width/260);ctx.strokeStyle='#42e8bd';ctx.fillStyle='#ffcf58';
  for(const [a,b] of CONNECTIONS){const p=landmarks[a],q=landmarks[b];if(p.visibility>.35&&q.visibility>.35){ctx.beginPath();ctx.moveTo(p.x*canvas.width,p.y*canvas.height);ctx.lineTo(q.x*canvas.width,q.y*canvas.height);ctx.stroke();}}
  for(const p of landmarks){if(p.visibility>.35){ctx.beginPath();ctx.arc(p.x*canvas.width,p.y*canvas.height,Math.max(4,canvas.width/145),0,Math.PI*2);ctx.fill();ctx.strokeStyle='#071326';ctx.lineWidth=1.5;ctx.stroke();ctx.strokeStyle='#42e8bd';ctx.lineWidth=Math.max(2,canvas.width/260);}}
  // Flèches cyan : orientation/placement de chaque pied (cheville vers pointe du pied).
  [[27,31],[28,32]].forEach(([ankle,toe])=>{if(landmarks[ankle].visibility>.35&&landmarks[toe].visibility>.35){const a=px(landmarks[ankle]),b=px(landmarks[toe]);drawArrow(ctx,a.x,a.y,b.x,b.y,'#39c9ff',Math.max(2,canvas.width/300));}});
  // Flèches orange : déplacement observé des chevilles entre deux images échantillonnées.
  if(previous){[[27,27],[28,28]].forEach(([oldIndex,newIndex])=>{const a=previous[oldIndex],b=landmarks[newIndex];if(a.visibility>.45&&b.visibility>.45){const start=px(a),end=px(b);if(Math.hypot(end.x-start.x,end.y-start.y)>canvas.width*.012)drawArrow(ctx,start.x,start.y,end.x,end.y,'#ff9b42',Math.max(3,canvas.width/240));}});}
  // Mise en évidence limitée au geste et au critère choisis par le coach.
  const focusIds=new Set(focus?.highlighted_landmarks||[]);
  focusIds.forEach(index=>{
    const point=landmarks[index];
    if(point&&point.visibility>.45){
      const p=px(point),radius=Math.max(7,canvas.width/65);
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);
      ctx.strokeStyle='#ff4f8b';ctx.lineWidth=Math.max(3,canvas.width/190);ctx.stroke();
      ctx.fillStyle='rgba(255,79,139,.16)';ctx.fill();
    }
  });
  const drawAngle=(a,b,c,value,label)=>{
    if(!value||[a,b,c].some(index=>!landmarks[index]||landmarks[index].visibility<.5))return;
    const p1=px(landmarks[a]),p2=px(landmarks[b]),p3=px(landmarks[c]);
    const start=Math.atan2(p1.y-p2.y,p1.x-p2.x),end=Math.atan2(p3.y-p2.y,p3.x-p2.x);
    let delta=end-start;while(delta>Math.PI)delta-=Math.PI*2;while(delta< -Math.PI)delta+=Math.PI*2;
    ctx.beginPath();ctx.arc(p2.x,p2.y,Math.max(14,canvas.width/34),start,start+delta,delta<0);
    ctx.strokeStyle='#ff4f8b';ctx.lineWidth=Math.max(3,canvas.width/210);ctx.stroke();
    ctx.fillStyle='#ff4f8b';ctx.font='bold 13px system-ui';ctx.fillText(label+' '+value+'°',p2.x+8,p2.y-10);
  };
  if(['serve','smash','forehand','backhand','slice','volley'].includes(focus?.stroke_type)||/coude|bras|lancer/i.test(focus?.criterion_label||'')){
    drawAngle(11,13,15,angles.left_elbow,'Coude G');
    drawAngle(12,14,16,angles.right_elbow,'Coude D');
  }
  if(/flexion|jambes|appuis|position basse/i.test(focus?.criterion_label||'')||['serve','smash','footwork','return'].includes(focus?.stroke_type)){
    drawAngle(23,25,27,angles.left_knee,'Genou G');
    drawAngle(24,26,28,angles.right_knee,'Genou D');
  }
  if(focus?.stroke_type==='forehand'||focus?.stroke_type==='backhand'||focus?.stroke_type==='volley'){
    const left=px(landmarks[11]),leftHip=px(landmarks[23]),right=px(landmarks[12]),rightHip=px(landmarks[24]);
    if(landmarks[11].visibility>.5&&landmarks[23].visibility>.5)drawArrow(ctx,left.x,left.y,leftHip.x,leftHip.y,'#ff4f8b',Math.max(2,canvas.width/300));
    if(landmarks[12].visibility>.5&&landmarks[24].visibility>.5)drawArrow(ctx,right.x,right.y,rightHip.x,rightHip.y,'#ff4f8b',Math.max(2,canvas.width/300));
  }
  const labels=[['bras-tronc G',angles.left_arm_torso],['bras-tronc D',angles.right_arm_torso],['coude G',angles.left_elbow],['coude D',angles.right_elbow],['écartement jambes',angles.leg_spread]];
  ctx.fillStyle='rgba(4,15,28,.86)';ctx.fillRect(8,8,Math.min(canvas.width-16,Math.max(230,canvas.width*.43)),Math.min(canvas.height-16,26+labels.length*17));
  ctx.fillStyle='#fff';ctx.font='bold 12px system-ui';ctx.fillText('Coach In · '+timestamp.toFixed(2)+' s',16,25);
  ctx.font='11px system-ui';labels.forEach((item,index)=>{ctx.fillStyle=index<2?'#a9f1ff':'#fff';ctx.fillText(item[0]+ ' : '+(item[1]===null||item[1]===undefined?'—':item[1]+'°'),16,43+index*15);});
  return canvas.toDataURL('image/jpeg',.42);
}
export async function analyzeVideoPose(file,{startSeconds=0,endSeconds=null,onProgress=null,strokeType='general',criterionLabel='',subtheme='',runtimeTimeoutMs=DEFAULT_RUNTIME_TIMEOUT_MS,modelTimeoutMs=DEFAULT_MODEL_TIMEOUT_MS,seekTimeoutMs=DEFAULT_SEEK_TIMEOUT_MS}={}){
  let landmarker,video,objectUrl,analysisCanvas;
  const technicalFocus=resolveVideoTechniqueFocus({strokeType,criterionLabel,subtheme});
  try{
    reportProgress(onProgress,'engine',2,'Chargement du moteur d’analyse…');
    const {mp,vision,source:runtimeSource}=await loadMediaPipeRuntime(runtimeTimeoutMs);
    reportProgress(onProgress,'model',10,'Préparation du modèle de détection…');
    const options={runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.45,minPosePresenceConfidence:.45,minTrackingConfidence:.45};
    try{
      landmarker=await withTimeout(mp.PoseLandmarker.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL_URL,delegate:'GPU'}}),modelTimeoutMs,'Le modèle de détection met trop de temps à démarrer sur Safari. Ferme les autres onglets puis réessaie.');
    }catch(gpuError){
      if(gpuError?.code==='VIDEO_ANALYSIS_TIMEOUT')throw gpuError;
      reportProgress(onProgress,'model',14,'Adaptation du moteur pour cet iPhone…');
      landmarker=await withTimeout(mp.PoseLandmarker.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL_URL,delegate:'CPU'}}),modelTimeoutMs,'Le modèle de détection ne démarre pas sur cet iPhone. Réessaie avec une vidéo plus courte.');
    }
    reportProgress(onProgress,'metadata',18,'Ouverture de la vidéo…');
    video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='metadata';objectUrl=URL.createObjectURL(file);
    await new Promise((resolve,reject)=>{
      let settled=false;
      const cleanup=()=>{clearTimeout(timer);video.removeEventListener('loadedmetadata',ready);video.removeEventListener('error',fail);};
      const finish=(callback,value)=>{if(settled)return;settled=true;cleanup();callback(value);};
      const ready=()=>finish(resolve);
      const fail=()=>finish(reject,new Error('Vidéo illisible pour la détection de pose. Vérifie que le fichier est bien téléchargé sur ton téléphone.'));
      const timer=setTimeout(()=>finish(reject,new Error('Le téléphone ne parvient pas à décoder cette vidéo. Essaie une copie MP4 enregistrée localement dans Photos.')),20000);
      video.addEventListener('loadedmetadata',ready,{once:true});
      video.addEventListener('error',fail,{once:true});
      video.src=objectUrl;
      video.load();
      if(video.readyState>=1&&Number.isFinite(video.duration)&&video.duration>0)ready();
    });
    const duration=Math.min(Number(video.duration)||0,600);if(!duration)throw new Error('Durée vidéo indisponible.');
    const analysisStart=Math.max(0,Math.min(duration,Number(startSeconds)||0));
    const requestedEnd=endSeconds===null||endSeconds===undefined||endSeconds===''?Math.min(duration,analysisStart+12):Number(endSeconds);
    const analysisEnd=Math.max(analysisStart,Math.min(duration,Number.isFinite(requestedEnd)?requestedEnd:Math.min(duration,analysisStart+12)));
    const analysisDuration=analysisEnd-analysisStart;
    if(analysisDuration<1)throw new Error('Choisis une séquence d’au moins 1 seconde.');
    if(analysisDuration>MAX_ANALYSIS_WINDOW_SECONDS)throw new Error('Pour une analyse précise, sélectionne une séquence de 15 secondes maximum.');
    const sampleCount=calculatePoseSampleCount(analysisDuration);
    const OVERLAY_SAMPLE_INDICES=overlayIndices(sampleCount);
    const frames=[],canvas=document.createElement('canvas');analysisCanvas=document.createElement('canvas');const analysisContext=analysisCanvas.getContext('2d',{alpha:false,willReadFrequently:false});if(!analysisContext)throw new Error('Canvas indisponible pour l’analyse vidéo.');const dimensions=scaledVideoDimensions(video.videoWidth,video.videoHeight,720);analysisCanvas.width=dimensions.width;analysisCanvas.height=dimensions.height;let overlay=null,bestVisibility=0,lastTimestamp=0;
    reportProgress(onProgress,'sampling',20,'Préparation des images à analyser…');
    for(let i=0;i<sampleCount;i++){
      const seconds=analysisStart+analysisDuration*(i+.5)/sampleCount;
      await waitForVideoSeek(video,seconds,seekTimeoutMs);
      reportProgress(onProgress,'sampling',20+((i+1)/sampleCount)*72,'Analyse vidéo : image '+(i+1)+' / '+sampleCount+'…');
      analysisContext.clearRect(0,0,analysisCanvas.width,analysisCanvas.height);analysisContext.drawImage(video,0,0,analysisCanvas.width,analysisCanvas.height);
      const result=landmarker.detectForVideo(analysisCanvas,Math.max(lastTimestamp+1,Math.round(seconds*1000)));lastTimestamp=Math.max(lastTimestamp+1,Math.round(seconds*1000));
      const points=result.landmarks?.[0];if(!points)continue;
      const landmarks=points.map(roundPoint),visible=landmarks.filter(p=>p.visibility>.5).length/landmarks.length;
      const leftKnee=calculateAngle2D(landmarks[23],landmarks[25],landmarks[27]),rightKnee=calculateAngle2D(landmarks[24],landmarks[26],landmarks[28]);
      const leftElbow=calculateAngle2D(landmarks[11],landmarks[13],landmarks[15]),rightElbow=calculateAngle2D(landmarks[12],landmarks[14],landmarks[16]);
      const leftHip=calculateAngle2D(landmarks[11],landmarks[23],landmarks[25]),rightHip=calculateAngle2D(landmarks[12],landmarks[24],landmarks[26]);
      // Angle bras-tronc au niveau de l'épaule et ouverture des jambes depuis le bassin.
      const leftArmTorso=calculateAngle2D(landmarks[23],landmarks[11],landmarks[13]),rightArmTorso=calculateAngle2D(landmarks[24],landmarks[12],landmarks[14]);
      const hipCenter={x:(landmarks[23].x+landmarks[24].x)/2,y:(landmarks[23].y+landmarks[24].y)/2};
      const legSpread=calculateAngle2D(landmarks[27],{...hipCenter,visibility:Math.min(landmarks[23].visibility,landmarks[24].visibility)},landmarks[28]);
      const footSpacing=Number(Math.abs(landmarks[27].x-landmarks[28].x).toFixed(3));
      const jointAngles={left_knee:leftKnee,right_knee:rightKnee,left_elbow:leftElbow,right_elbow:rightElbow,left_hip:leftHip,right_hip:rightHip,left_arm_torso:leftArmTorso,right_arm_torso:rightArmTorso,leg_spread:legSpread};
      const frameMetrics=calculateFrameMetrics(landmarks);
      const previous=frames.length?frames[frames.length-1].landmarks:null;
      const frameOverlay=OVERLAY_SAMPLE_INDICES.has(i)&&visible>.35?drawOverlay(canvas,analysisCanvas,landmarks,previous,seconds,jointAngles,technicalFocus):null;
      frames.push({timestamp:Number(seconds.toFixed(2)),visibility:Number(visible.toFixed(2)),landmarks,joint_angles:jointAngles,frame_metrics:frameMetrics,foot_spacing_image_ratio:footSpacing,overlay_data_url:frameOverlay});
      if(frameOverlay&&visible>bestVisibility&&visible>.48){bestVisibility=visible;overlay=frameOverlay;}
      // Laisse Safari rafraîchir l’interface et libérer le thread principal régulièrement.
      if((i+1)%3===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(!frames.length)return {available:false,reason:'Aucune silhouette complète détectée de façon exploitable.'};
    reportProgress(onProgress,'report',94,'Création du bilan d’analyse…');
    reportProgress(onProgress,'complete',100,'Analyse terminée. Enregistrement du bilan…');
    return {available:true,duration_seconds:Number(duration.toFixed(2)),model:'MediaPipe Pose Landmarker Lite · '+runtimeSource,frames,overlay_data_url:overlay,summary:{frames_detected:frames.length,samples_requested:sampleCount,analysis_start_seconds:Number(analysisStart.toFixed(2)),analysis_end_seconds:Number(analysisEnd.toFixed(2)),analysis_duration_seconds:Number(analysisDuration.toFixed(2)),sample_rate_hz:Number((sampleCount/analysisDuration).toFixed(2)),annotated_images:frames.filter(f=>Boolean(f.overlay_data_url)).length,metrics:summarizeFrameMetrics(frames),mean_visibility:Number((frames.reduce((s,f)=>s+f.visibility,0)/frames.length).toFixed(2)),best_frame_timestamp:frames.reduce((best,f)=>f.visibility>best.visibility?f:best,frames[0]).timestamp,measurements_note:sampleCount+' instants sont échantillonnés sur une fenêtre de '+analysisDuration.toFixed(1)+' s (jusqu’à 10 par seconde, plafonnés à 120) ; jusqu’à 8 images sont annotées. Angles bras-tronc, coude et ouverture des jambes estimés en 2D image. Flèches cyan : orientation des pieds ; flèches orange : déplacement apparent des chevilles entre images, indicateur de mouvement et non mesure de force.'}};
  }catch(error){return {available:false,reason:error?.message||'Détection de pose indisponible.'};}
  finally{try{landmarker?.close();}catch{}if(objectUrl)URL.revokeObjectURL(objectUrl);if(video){video.removeAttribute('src');video.load();}if(analysisCanvas){analysisCanvas.width=0;analysisCanvas.height=0;}}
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

const COMPARABLE_POSE_METRICS={
  shoulder_tilt_deg:{label:'Inclinaison des épaules',unit:'°'},
  pelvis_tilt_deg:{label:'Inclinaison du bassin',unit:'°'},
  trunk_lean_from_vertical_deg:{label:'Inclinaison du tronc',unit:'°'},
  left_knee_flexion_proxy_deg:{label:'Flexion estimée genou gauche',unit:'°'},
  right_knee_flexion_proxy_deg:{label:'Flexion estimée genou droit',unit:'°'},
  left_elbow_interior_angle_deg:{label:'Angle du coude gauche',unit:'°'},
  right_elbow_interior_angle_deg:{label:'Angle du coude droit',unit:'°'},
  stance_width_to_body_height_ratio:{label:'Écartement relatif des appuis',unit:''}
};
/**
 * Compare les moyennes descriptives de deux analyses compatibles.
 * Ne classe jamais une variation comme amélioration : le coach l'interprète.
 */
export function comparePoseMetricSummaries(current,previous,{minSamples=3}={}){
  if(!current||!previous||typeof current!=='object'||typeof previous!=='object')return [];
  const minimum=Math.max(1,Math.floor(Number(minSamples)||3));
  return Object.entries(COMPARABLE_POSE_METRICS).flatMap(([key,definition])=>{
    const now=current[key],before=previous[key];
    if(!Number.isFinite(now?.mean)||!Number.isFinite(before?.mean)||Number(now.valid_samples)<minimum||Number(before.valid_samples)<minimum)return [];
    const currentValue=Number(now.mean),previousValue=Number(before.mean);
    return [{
      key,label:definition.label,unit:definition.unit,
      current:currentValue,previous:previousValue,
      delta:Number((currentValue-previousValue).toFixed(2)),
      valid_samples:Math.min(Number(now.valid_samples),Number(before.valid_samples))
    }];
  });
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
