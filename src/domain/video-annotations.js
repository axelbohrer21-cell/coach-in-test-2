const COLORS=new Set(['#ff5a5f','#ffe66d','#36d399','#4da3ff','#ffffff']);
const TOOLS=new Set(['arrow','line','circle','freehand']);
function validPoint(point){
  const x=Number(point?.x),y=Number(point?.y);
  return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=1&&y>=0&&y<=1?{x:Number(x.toFixed(4)),y:Number(y.toFixed(4))}:null;
}
export function normalizeVideoAnnotations(value){
  if(!Array.isArray(value))return [];
  return value.map(item=>{
    const tool=TOOLS.has(item?.tool)?item.tool:null;
    const points=Array.isArray(item?.points)?item.points.map(validPoint).filter(Boolean).slice(0,240):[];
    const color=COLORS.has(item?.color)?item.color:'#ff5a5f';
    if(!tool||points.length<(tool==='circle'||tool==='line'||tool==='arrow'?2:2))return null;
    const start=Number(item.start_seconds),end=Number(item.end_seconds);
    const hasWindow=Number.isFinite(start)&&start>=0&&Number.isFinite(end)&&end>=start&&end<=20;
    return {id:typeof item.id==='string'?item.id:'',tool,color,points,...(hasWindow?{start_seconds:Number(start.toFixed(3)),end_seconds:Number(end.toFixed(3))}:{})};
  }).filter(Boolean).slice(-100);
}
export function createVideoAnnotation({id,tool,color,points,start_seconds,end_seconds}){
  if(typeof id!=='string'||!id||!TOOLS.has(tool)||!COLORS.has(color)||!Array.isArray(points))return null;
  const clean=points.map(validPoint).filter(Boolean).slice(0,240);
  if(clean.length<2)return null;
  const start=Number(start_seconds),end=Number(end_seconds);
  const hasWindow=start_seconds!==undefined&&end_seconds!==undefined&&Number.isFinite(start)&&start>=0&&Number.isFinite(end)&&end>=start&&end<=20;
  if((start_seconds!==undefined||end_seconds!==undefined)&&!hasWindow)return null;
  return {id,tool,color,points:clean,...(hasWindow?{start_seconds:Number(start.toFixed(3)),end_seconds:Number(end.toFixed(3))}:{})};
}
export function updateVideoAnnotationWindow(value,id,start_seconds,end_seconds){
  const rows=normalizeVideoAnnotations(value);
  const start=Number(start_seconds),end=Number(end_seconds);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<start||end>20)return rows;
  return rows.map(item=>item.id===id?{...item,start_seconds:Number(start.toFixed(3)),end_seconds:Number(end.toFixed(3))}:item);
}
export function removeVideoAnnotation(value,id){
  return normalizeVideoAnnotations(value).filter(item=>item.id!==id);
}
export function moveVideoAnnotationPoint(value,id,index,x,y){
  const rows=normalizeVideoAnnotations(value),pointIndex=Number(index),nextX=Number(x),nextY=Number(y);
  if(!Number.isInteger(pointIndex)||pointIndex<0||!Number.isFinite(nextX)||!Number.isFinite(nextY))return rows;
  return rows.map(item=>item.id===id&&pointIndex<item.points.length?{...item,points:item.points.map((point,i)=>i===pointIndex?{x:Number(Math.max(0,Math.min(1,nextX)).toFixed(4)),y:Number(Math.max(0,Math.min(1,nextY)).toFixed(4))}:point)}:item);
}
export function moveVideoAnnotation(value,id,dx,dy){
  const rows=normalizeVideoAnnotations(value),x=Number(dx),y=Number(dy);
  if(!Number.isFinite(x)||!Number.isFinite(y))return rows;
  return rows.map(item=>item.id===id?{...item,points:item.points.map(point=>({x:Number(Math.max(0,Math.min(1,point.x+x)).toFixed(4)),y:Number(Math.max(0,Math.min(1,point.y+y)).toFixed(4))}))}:item);
}
export function renderVideoAnnotationSvg(value,scope='video',currentTime=null){
  const rows=normalizeVideoAnnotations(value).filter(item=>currentTime===null||currentTime===undefined||!Number.isFinite(Number(currentTime))||item.start_seconds===undefined||(Number(currentTime)>=item.start_seconds&&Number(currentTime)<=item.end_seconds));
  const marker='video-arrow-'+String(scope).replace(/[^a-zA-Z0-9_-]/g,'');
  const markerDefs=[...new Set(rows.filter(item=>item.tool==='arrow').map(item=>item.color))].map(color=>'<marker id="'+marker+'-'+color.slice(1)+'" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,6 L7,3 z" fill="'+color+'"/></marker>').join('');
  const shapes=rows.map(item=>{
    const points=item.points.map(p=>(p.x*1000).toFixed(1)+','+(p.y*1000).toFixed(1));
    const common='fill="none" stroke="'+item.color+'" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
    if(item.tool==='circle'){
      const a=item.points[0],b=item.points[item.points.length-1];
      return '<ellipse data-video-annotation-id="'+item.id+'" class="video-annotation-shape" pointer-events="stroke" cx="'+((a.x+b.x)*500).toFixed(1)+'" cy="'+((a.y+b.y)*500).toFixed(1)+'" rx="'+(Math.abs(a.x-b.x)*500).toFixed(1)+'" ry="'+(Math.abs(a.y-b.y)*500).toFixed(1)+'" '+common+'/>';
    }
    if(item.tool==='line'||item.tool==='arrow'){
      const a=item.points[0],b=item.points[item.points.length-1],line='<line data-video-annotation-id="'+item.id+'" class="video-annotation-shape" pointer-events="stroke" x1="'+(a.x*1000).toFixed(1)+'" y1="'+(a.y*1000).toFixed(1)+'" x2="'+(b.x*1000).toFixed(1)+'" y2="'+(b.y*1000).toFixed(1)+'" '+common+(item.tool==='arrow'?' marker-end="url(#'+marker+'-'+item.color.slice(1)+')"':'')+'/>';
      if(item.tool!=='line')return line;
      const distance=Math.hypot(b.x-a.x,b.y-a.y)*100,middleX=(a.x+b.x)*500,middleY=(a.y+b.y)*500;
      return '<g data-video-annotation-id="'+item.id+'" class="video-annotation-shape">'+line+'<text class="video-annotation-measurement" x="'+middleX.toFixed(1)+'" y="'+(middleY-18).toFixed(1)+'" text-anchor="middle" fill="'+item.color+'" font-size="30" font-weight="700" stroke="#071326" stroke-width="7" paint-order="stroke" vector-effect="non-scaling-stroke" pointer-events="none">'+distance.toFixed(1)+' % diag. image</text></g>';
    }
    const handles=item.points.map((point,index)=>'<circle class="video-annotation-point-handle" data-video-annotation-id="'+item.id+'" data-video-annotation-point-index="'+index+'" cx="'+(point.x*1000).toFixed(1)+'" cy="'+(point.y*1000).toFixed(1)+'" r="13" fill="#ffffff" stroke="'+item.color+'" stroke-width="5" vector-effect="non-scaling-stroke"/>').join('');
    return '<g data-video-annotation-id="'+item.id+'" class="video-annotation-shape"><polyline pointer-events="stroke" points="'+points.join(' ')+'" '+common+'/>'+handles+'</g>';
  }).join('');
  return '<defs>'+markerDefs+'</defs>'+shapes;
}
