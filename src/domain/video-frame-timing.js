/** Estime la cadence des images réellement présentées par le navigateur. */
export function estimateFrameDuration(intervals,fallback=1/30){
  const safeFallback=Number.isFinite(Number(fallback))&&Number(fallback)>0?Number(fallback):1/30;
  if(!Array.isArray(intervals))return safeFallback;
  const values=intervals.map(Number).filter(value=>Number.isFinite(value)&&value>=1/500&&value<=.15).sort((a,b)=>a-b);
  if(values.length<3)return safeFallback;
  const middle=Math.floor(values.length/2);
  const median=values.length%2?values[middle]:(values[middle-1]+values[middle])/2;
  return Number(median.toFixed(6));
}
