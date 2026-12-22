/** Outils d'angles personnalisés A–sommet–C calculés dans le plan de l'image. */
export function calculateCustomAngle2D(a,b,c,{minVisibility=.45}={}){
  if(!a||!b||!c)return null;
  if([a,b,c].some(point=>Number(point.visibility??1)<minVisibility))return null;
  const ux=Number(a.x)-Number(b.x),uy=Number(a.y)-Number(b.y);
  const vx=Number(c.x)-Number(b.x),vy=Number(c.y)-Number(b.y);
  if(![ux,uy,vx,vy].every(Number.isFinite))return null;
  const denominator=Math.hypot(ux,uy)*Math.hypot(vx,vy);
  if(denominator<1e-8)return null;
  const cosine=Math.max(-1,Math.min(1,(ux*vx+uy*vy)/denominator));
  return Number((Math.acos(cosine)*180/Math.PI).toFixed(1));
}
export function buildCustomAngleSeries(frames,jointIndices,{minVisibility=.45}={}){
  if(!Array.isArray(frames)||!Array.isArray(jointIndices)||jointIndices.length!==3)return [];
  const [a,b,c]=jointIndices.map(Number);
  if([a,b,c].some(index=>!Number.isInteger(index)||index<0)||new Set([a,b,c]).size!==3)return [];
  return frames.flatMap(frame=>{
    const points=frame?.landmarks;
    if(!Array.isArray(points)||![points[a],points[b],points[c]].every(Boolean))return [];
    const angle=calculateCustomAngle2D(points[a],points[b],points[c],{minVisibility});
    return angle===null||!Number.isFinite(Number(frame.timestamp))?[]:[{timestamp:Number(frame.timestamp),angle}];
  }).sort((x,y)=>x.timestamp-y.timestamp);
}
export function summarizeCustomAngleSeries(series){
  const values=(Array.isArray(series)?series:[]).map(item=>item?.angle).filter(Number.isFinite);
  if(!values.length)return null;
  return {min:Math.min(...values),max:Math.max(...values),mean:Number((values.reduce((sum,value)=>sum+value,0)/values.length).toFixed(1)),samples:values.length};
}
