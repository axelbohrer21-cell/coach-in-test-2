import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVideoAnnotations, createVideoAnnotation, renderVideoAnnotationSvg } from './video-annotations.js';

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
