const MAX_NOTE_LENGTH=500;
export const VIDEO_PHASE_LABELS={preparation:'Préparation',armement:'Armement',acceleration:'Accélération',contact:'Contact',accompagnement:'Accompagnement',replacement:'Replacement'};
const VIDEO_PHASES=new Set(Object.keys(VIDEO_PHASE_LABELS));
export const videoPhaseLabel=value=>VIDEO_PHASE_LABELS[value]||'';
export function normalizeVideoTimestampNotes(value){
  if(!Array.isArray(value))return [];
  return value.map(note=>{
    const timestamp=Number(note?.timestamp),text=typeof note?.text==='string'?note.text.trim().slice(0,MAX_NOTE_LENGTH):'';
    if(!Number.isFinite(timestamp)||timestamp<0||timestamp>600||!text)return null;
    return {id:typeof note.id==='string'?note.id:'',timestamp:Number(timestamp.toFixed(2)),text,phase:VIDEO_PHASES.has(note.phase)?note.phase:'',created_at:typeof note.created_at==='string'?note.created_at:''};
  }).filter(Boolean).sort((a,b)=>a.timestamp-b.timestamp);
}
export function createVideoTimestampNote(notes,timestamp,text,id,createdAt,phase=''){
  const seconds=Number(timestamp),content=typeof text==='string'?text.trim().slice(0,MAX_NOTE_LENGTH):'';
  if(!Number.isFinite(seconds)||seconds<0||seconds>600||!content||typeof id!=='string'||!id||(phase&&!VIDEO_PHASES.has(phase)))return null;
  return {id,timestamp:Number(seconds.toFixed(2)),text:content,phase:phase||'',created_at:typeof createdAt==='string'?createdAt:''};
}
export function formatVideoTimestamp(value){
  const seconds=Number(value);
  if(!Number.isFinite(seconds)||seconds<0)return '—';
  const minutes=Math.floor(seconds/60),remaining=(seconds-minutes*60).toFixed(2).padStart(5,'0');
  return String(minutes).padStart(2,'0')+':'+remaining;
}
