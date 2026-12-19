/** Comparaison descriptive de courbes d'angles 2D entre deux vidéos compatibles. */
export function normalizeAngleCurve(series,{minSamples=3}={}){
 const rows=(Array.isArray(series)?series:[]).filter(item=>Number.isFinite(Number(item?.timestamp))&&Number.isFinite(Number(item?.angle))).map(item=>({timestamp:Number(item.timestamp),angle:Number(item.angle)})).sort((a,b)=>a.timestamp-b.timestamp);
 const unique=rows.filter((item,index)=>index===0||item.timestamp>rows[index-1].timestamp);
 if(unique.length<Math.max(2,minSamples))return [];
 const first=unique[0].timestamp,last=unique.at(-1).timestamp,span=last-first;
 return unique.map(item=>({progress:span>0?(item.timestamp-first)/span:0,timestamp:item.timestamp,angle:item.angle}));
}
export function compareAngleCurves(current,reference,{minSamples=3,sampleCount=21}={}){
 const a=normalizeAngleCurve(current,{minSamples}),b=normalizeAngleCurve(reference,{minSamples});
 if(!a.length||!b.length)return {comparable:false,reason:'Pas assez d’images exploitables pour comparer les deux courbes.',points:[]};
 const interpolate=(series,p)=>{
  if(p<=series[0].progress)return series[0].angle;
  if(p>=series.at(-1).progress)return series.at(-1).angle;
  let i=1;while(i<series.length&&series[i].progress<p)i++;
  const left=series[i-1],right=series[i],span=right.progress-left.progress;
  return span<=0?right.angle:left.angle+(right.angle-left.angle)*(p-left.progress)/span;
 };
 const count=Math.max(3,Math.min(101,Math.floor(sampleCount)));
 const points=Array.from({length:count},(_,i)=>{const progress=i/(count-1),currentAngle=interpolate(a,progress),referenceAngle=interpolate(b,progress);return {progress:Number(progress.toFixed(3)),current:currentAngle,reference:referenceAngle,delta:Number((currentAngle-referenceAngle).toFixed(1))};});
 const deltas=points.map(point=>point.delta);
 return {comparable:true,points,meanAbsoluteDifference:Number((deltas.reduce((sum,value)=>sum+Math.abs(value),0)/deltas.length).toFixed(1)),maxAbsoluteDifference:Number(Math.max(...deltas.map(Math.abs)).toFixed(1)),samplesCurrent:a.length,samplesReference:b.length,note:'Écart descriptif entre courbes alignées sur leur progression temporelle relative ; ne constitue pas une mesure de progrès.'};
}
