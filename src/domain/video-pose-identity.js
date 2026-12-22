const CORE = [11, 12, 23, 24];
const MIN_VISIBILITY = 0.45;
const MAX_OCCLUSION_MS = 900;

const valid = p => Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.y)) &&
  p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && Number(p?.visibility ?? 0) >= MIN_VISIBILITY;

function describePose(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 33 || CORE.some(i => !valid(landmarks[i]))) return null;
  const mid = (a,b) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const shoulder = mid(landmarks[11],landmarks[12]);
  const pelvis = mid(landmarks[23],landmarks[24]);
  const torso = Math.hypot(shoulder.x-pelvis.x,shoulder.y-pelvis.y);
  const width = Math.hypot(landmarks[11].x-landmarks[12].x,landmarks[11].y-landmarks[12].y);
  if (torso < 0.015 || width < 0.008) return null;
  return {
    anchor:{x:(shoulder.x+pelvis.x)/2,y:(shoulder.y+pelvis.y)/2},
    torso, shoulder_to_torso:width/torso,
    hip_to_torso:Math.hypot(landmarks[23].x-landmarks[24].x,landmarks[23].y-landmarks[24].y)/torso,
    shoulder
  };
}

function candidateQuality(landmarks) {
  const count = landmarks.filter(valid).length;
  return count / 33;
}

/**
 * Associates MediaPipe's multiple pose candidates with one selected player.
 * Missing detections never produce synthetic landmarks. During brief occlusion,
 * the identity descriptor is retained solely for matching a real reacquired pose.
 */
export function selectLockedPoseCandidate(candidates, previousState = null, timestampMs = 0, selectedCandidateIndex = null) {
  const timestamp = Number(timestampMs);
  const poses = (Array.isArray(candidates) ? candidates : []).map((landmarks,index) => ({
    landmarks, index, descriptor:describePose(landmarks), quality:candidateQuality(landmarks)
  })).filter(item => item.descriptor && item.quality >= 0.24);

  if (previousState?.expired) return {landmarks:null,status:'identity_lost',state:previousState,diagnostics:{candidate_count:poses.length,reason:'manual_reselection_required'}};
  if (!previousState?.locked) {
    if (!poses.length) return {landmarks:null,status:'not_selected',state:null,diagnostics:{candidate_count:0}};
    // Never guess the coach's target when several people are visible. A caller may
    // pass the candidate index selected explicitly by the coach; a single candidate
    // remains safe to lock automatically.
    const selected = Number.isInteger(selectedCandidateIndex)
      ? poses.find(item => item.index === selectedCandidateIndex)
      : poses.length === 1 ? poses[0] : null;
    if (!selected) {
      return {
        landmarks:null,status:'selection_required',state:null,
        diagnostics:{
          candidate_count:poses.length,
          reason:'multiple_people_detected_choose_target',
          candidates:poses.map(item=>({index:item.index,quality:Number(item.quality.toFixed(3)),anchor:item.descriptor.anchor}))
        }
      };
    }
    if (!Number.isFinite(timestamp) || timestamp < 0) {
      return {landmarks:null,status:'identity_uncertain',state:null,diagnostics:{candidate_count:poses.length,reason:'invalid_timestamp'}};
    }
    return {
      landmarks:selected.landmarks,status:'selected',
      state:{locked:true,last_seen_ms:timestamp,descriptor:selected.descriptor,velocity:{x:0,y:0},last_timestamp_ms:timestamp},
      diagnostics:{candidate_count:poses.length,selected_index:selected.index,association_cost:0,selection_source:Number.isInteger(selectedCandidateIndex)?'explicit':'single_candidate'}
    };
  }

  const elapsed = timestamp - Number(previousState.last_seen_ms);
  // A repeated or out-of-order frame must not create an artificial near-infinite
  // velocity (dt≈0), nor update the identity anchor. Keep the last valid lock.
  if (!Number.isFinite(timestamp) || elapsed <= 0) {
    return {landmarks:null,status:'identity_uncertain',state:previousState,diagnostics:{candidate_count:poses.length,reason:'non_increasing_timestamp'}};
  }
  if (!poses.length) {
    const expired = elapsed > MAX_OCCLUSION_MS;
    return {
      landmarks:null,status:expired?'identity_lost':'occluded',
      state:expired?{locked:true,expired:true}:previousState,
      diagnostics:{candidate_count:0,occlusion_ms:elapsed,identity_retained:!expired}
    };
  }
  if (elapsed > MAX_OCCLUSION_MS) {
    return {landmarks:null,status:'identity_lost',state:{locked:true,expired:true},diagnostics:{candidate_count:poses.length,occlusion_ms:elapsed}};
  }

  const dt = elapsed / 1000;
  const old = previousState.descriptor;
  const velocity = previousState.velocity || {x:0,y:0};
  const predicted = {x:old.anchor.x+velocity.x*dt,y:old.anchor.y+velocity.y*dt};
  // If any plausible candidate contradicts the previous motion, the old
  // velocity is stale for this frame. Score every candidate against the last
  // observed anchor; otherwise a distractor on the extrapolated path can win.
  const reversalObserved = poses.some(item => {
    const d = item.descriptor;
    const dx = d.anchor.x - old.anchor.x;
    const dy = d.anchor.y - old.anchor.y;
    return dx * velocity.x + dy * velocity.y < -0.0004;
  });
  const candidatePrediction = reversalObserved ? old.anchor : predicted;
  const ranked = poses.map(item => {
    const d = item.descriptor;
    const distance = Math.hypot(d.anchor.x-candidatePrediction.x,d.anchor.y-candidatePrediction.y);
    const scale = Math.abs(Math.log(d.torso/old.torso));
    const shape = Math.abs(d.shoulder_to_torso-old.shoulder_to_torso) + 0.7*Math.abs(d.hip_to_torso-old.hip_to_torso);
    const cost = distance*1.6 + scale*0.28 + shape*0.16;
    return {...item,cost,distance,scale,shape};
  }).sort((a,b)=>a.cost-b.cost);

  const best = ranked[0], second = ranked[1];
  // Reject ambiguous crossings rather than silently switching to another person.
  if (!best || best.cost > 0.62 || (second && second.cost-best.cost < 0.075)) {
    return {landmarks:null,status:'identity_uncertain',state:previousState,diagnostics:{
      candidate_count:poses.length,best_cost:best?.cost ?? null,ambiguity_margin:second?second.cost-best.cost:null
    }};
  }

  const measuredVelocity = {x:(best.descriptor.anchor.x-old.anchor.x)/dt,y:(best.descriptor.anchor.y-old.anchor.y)/dt};
  const nextVelocity = {x:0.35*velocity.x+0.65*measuredVelocity.x,y:0.35*velocity.y+0.65*measuredVelocity.y};
  return {
    landmarks:best.landmarks,status:'locked',
    state:{locked:true,last_seen_ms:timestamp,last_timestamp_ms:timestamp,descriptor:best.descriptor,velocity:nextVelocity},
    diagnostics:{candidate_count:poses.length,selected_index:best.index,association_cost:Number(best.cost.toFixed(3)),distance:Number(best.distance.toFixed(3)),shape_difference:Number(best.shape.toFixed(3))}
  };
}
