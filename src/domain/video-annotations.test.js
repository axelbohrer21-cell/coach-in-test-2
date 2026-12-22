import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVideoAnnotations, createVideoAnnotation, renderVideoAnnotationSvg, updateVideoAnnotationWindow, removeVideoAnnotation, moveVideoAnnotation, moveVideoAnnotationPoint } from './video-annotations.js';

test('normalizes only supported tools, safe colors and normalized points',()=>{
 const rows=normalizeVideoAnnotations([{id:'a',tool:'arrow',color:'#ff5a5f',points:[{x:0,y:0},{x:1,y:1}]},{id:'b',tool:'script',color:'url(javascript:alert(1))',points:[{x:0,y:0},{x:1,y:1}]},{id:'c',tool:'line',color:'#fff',points:[{x:-1,y:0},{x:1,y:1}]}]);
 assert.equal(rows.length,1);assert.equal(rows[0].tool,'arrow');assert.deepEqual(rows[0].points,[{x:0,y:0},{x:1,y:1}]);
});
test('rejects malformed annotations and accepts valid freehand strokes',()=>{
 assert.equal(createVideoAnnotation({id:'x',tool:'line',color:'#ff5a5f',points:[{x:0.5,y:0.5}]}),null);
 assert.deepEqual(createVideoAnnotation({id:'x',tool:'freehand',color:'#36d399',points:[{x:0.1,y:0.2},{x:0.4,y:0.5}]}),{id:'x',tool:'freehand',color:'#36d399',points:[{x:0.1,y:0.2},{x:0.4,y:0.5}]});
});
test('renders SVG only from normalized safe annotations',()=>{
 const html=renderVideoAnnotationSvg([{id:'x',tool:'arrow',color:'#4da3ff',points:[{x:0,y:0},{x:1,y:1}]}],'analysis-1');
 assert.match(html,/marker-end="url\(#video-arrow-analysis-1-4da3ff\)"/);assert.match(html,/stroke="#4da3ff"/);assert.doesNotMatch(html,/javascript:/);
});

test('renders distinct arrow markers for each selected color',()=>{
 const html=renderVideoAnnotationSvg([
  {id:'a',tool:'arrow',color:'#ff5a5f',points:[{x:.1,y:.1},{x:.2,y:.2}]},
  {id:'b',tool:'arrow',color:'#36d399',points:[{x:.3,y:.3},{x:.4,y:.4}]},
 ],'colors');
 assert.match(html,/video-arrow-colors-ff5a5f/);
 assert.match(html,/video-arrow-colors-36d399/);
 assert.match(html,/marker-end="url\(#video-arrow-colors-ff5a5f\)"/);
 assert.match(html,/marker-end="url\(#video-arrow-colors-36d399\)"/);
});


test('keeps timestamped annotations visible only inside their video interval', () => {
  const annotation = createVideoAnnotation({
    id: 'timed-arrow', tool: 'arrow', color: '#ff5a5f',
    points: [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.7 }],
    start_seconds: 4.25, end_seconds: 5.75,
  });
  assert.equal(annotation.start_seconds, 4.25);
  assert.match(renderVideoAnnotationSvg([annotation], 'clip', 5), /<line/);
  assert.match(renderVideoAnnotationSvg([annotation], 'clip'), /<line/);
  assert.doesNotMatch(renderVideoAnnotationSvg([annotation], 'clip', 6), /<line/);
});

test('rejects invalid annotation time windows and preserves legacy untimed annotations', () => {
  assert.equal(createVideoAnnotation({
    id: 'bad', tool: 'line', color: '#ff5a5f',
    points: [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.7 }],
    start_seconds: 7, end_seconds: 6,
  }), null);
  const legacy = createVideoAnnotation({
    id: 'legacy', tool: 'line', color: '#ff5a5f',
    points: [{ x: 0.1, y: 0.2 }, { x: 0.8, y: 0.7 }],
  });
  assert.match(renderVideoAnnotationSvg([legacy], 'clip', 19), /<line/);
});

test('edits an annotation time window and rejects invalid timeline ranges',()=>{
 const rows=[{id:'a',tool:'line',color:'#ff5a5f',points:[{x:.1,y:.2},{x:.8,y:.7}],start_seconds:1,end_seconds:2}];
 const edited=updateVideoAnnotationWindow(rows,'a',3.25,4.75);
 assert.equal(edited[0].start_seconds,3.25);assert.equal(edited[0].end_seconds,4.75);
 assert.deepEqual(updateVideoAnnotationWindow(rows,'a',5,4),rows);
});
test('removes only the selected annotation from the timeline',()=>{
 const rows=['a','b'].map(id=>({id,tool:'line',color:'#ff5a5f',points:[{x:.1,y:.2},{x:.8,y:.7}]}));
 assert.deepEqual(removeVideoAnnotation(rows,'a').map(item=>item.id),['b']);
});


test('moves only the selected annotation while keeping all points inside the video frame',()=>{
 const rows=[{id:'move',tool:'freehand',color:'#36d399',points:[{x:.2,y:.3},{x:.4,y:.5}]},{id:'stay',tool:'line',color:'#ff5a5f',points:[{x:.1,y:.1},{x:.9,y:.9}]}];
 const moved=moveVideoAnnotation(rows,'move',.1,-.1);
 assert.deepEqual(moved[0].points,[{x:.3,y:.2},{x:.5,y:.4}]);
 assert.deepEqual(moved[1],rows[1]);
 const clamped=moveVideoAnnotation(rows,'move',1,1);
 assert.deepEqual(clamped[0].points,[{x:1,y:1},{x:1,y:1}]);
});

test('moves one selected freehand point and clamps it to the video frame',()=>{
 const rows=[{id:'curve',tool:'freehand',color:'#36d399',points:[{x:.1,y:.2},{x:.4,y:.5},{x:.8,y:.7}]}];
 const edited=moveVideoAnnotationPoint(rows,'curve',1,.55,.35);
 assert.deepEqual(edited[0].points,[{x:.1,y:.2},{x:.55,y:.35},{x:.8,y:.7}]);
 assert.deepEqual(moveVideoAnnotationPoint(rows,'curve',9,.2,.3),rows);
 assert.deepEqual(moveVideoAnnotationPoint(rows,'curve',1,2,-1)[0].points,[{x:.1,y:.2},{x:1,y:0},{x:.8,y:.7}]);
});
test('renders draggable handles for freehand points only',()=>{
 const html=renderVideoAnnotationSvg([{id:'curve',tool:'freehand',color:'#36d399',points:[{x:.1,y:.2},{x:.4,y:.5}]}],'edit');
 assert.match(html,/data-video-annotation-point-index="0"/);
 assert.match(html,/data-video-annotation-point-index="1"/);
});


test('line annotations display a normalized 2D image-distance label',()=>{
  const svg=renderVideoAnnotationSvg([{id:'measure-1',tool:'line',color:'#ffe66d',points:[{x:.1,y:.2},{x:.4,y:.6}]}]);
  assert.match(svg,/data-video-annotation-id="measure-1"/);
  assert.match(svg,/class="video-annotation-measurement"/);
  assert.match(svg,/50\.0 % diag\. image/);
});
