const finite=value=>Number.isFinite(Number(value));

export function buildCoachPhaseReview(proposedSegments, formValues, { durationSeconds, reviewedBy, reviewedAt=new Date().toISOString() }={}) {
  if(!Array.isArray(proposedSegments)||!proposedSegments.length) throw new Error('Aucune phase proposée à vérifier.');
  if(!Number.isFinite(Number(durationSeconds))||Number(durationSeconds)<=0) throw new Error('Durée vidéo invalide.');
  const segments=proposedSegments.map((source,index)=>{
    const value=formValues[index]||{};
    const label=String(value.label??'').trim().slice(0,60);
    const start=Number(value.start_seconds),end=Number(value.end_seconds);
    const status=value.status==='validated'?'validated':'to_review';
    if(!label||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>Number(durationSeconds)) {
      throw new Error('Vérifie le nom et les bornes temporelles de chaque phase. La fin doit être après le début.');
    }
    return {...source,label,start_seconds:Number(start.toFixed(2)),end_seconds:Number(end.toFixed(2)),duration_seconds:Number((end-start).toFixed(2)),status,reviewed_at:reviewedAt};
  }).sort((a,b)=>a.start_seconds-b.start_seconds);
  for(let index=1;index<segments.length;index++){
    if(segments[index].start_seconds<segments[index-1].end_seconds) throw new Error('Les phases ne peuvent pas se chevaucher. Corrige les bornes temporelles.');
  }
  return {segments,reviewed_at:reviewedAt,reviewed_by:reviewedBy||null};
}

export function mergeReviewedVideoPhases(proposedSegments, reviewedSegments=[]) {
  if(!Array.isArray(proposedSegments)) return [];
  const reviewedById=new Map((Array.isArray(reviewedSegments)?reviewedSegments:[]).map(segment=>[segment.id,segment]));
  return proposedSegments.map(source=>({...source,...(reviewedById.get(source.id)||{})}));
}

export function playerVisibleVideoPhases(reviewedSegments, { shared=false }={}) {
  if(!shared||!Array.isArray(reviewedSegments)) return [];
  return reviewedSegments.filter(segment=>segment?.status==='validated');
}
