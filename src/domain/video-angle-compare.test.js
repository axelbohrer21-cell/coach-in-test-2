import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAngleCurve, compareAngleCurves } from './video-angle-compare.js';

test('normalizes curves by relative time and removes duplicate timestamps',()=>{
 const curve=normalizeAngleCurve([
  {timestamp:3,angle:100},
  {timestamp:1,angle:70},
  {timestamp:1,angle:72},
  {timestamp:2,angle:85},
 ]);
 assert.deepEqual(curve.map(x=>x.progress),[0,0.5,1]);
 assert.equal(curve[0].angle,70);
});

test('compares two curves on a shared relative timeline without classifying progress',()=>{
 const result=compareAngleCurves(
  [{timestamp:0,angle:90},{timestamp:1,angle:95},{timestamp:2,angle:100}],
  [{timestamp:4,angle:80},{timestamp:6,angle:85},{timestamp:8,angle:90}],
 );
 assert.equal(result.comparable,true);
 assert.equal(result.meanAbsoluteDifference,10);
 assert.match(result.note,/ne constitue pas une mesure de progrès/);
});

test('rejects curves with too few valid samples',()=>{
 assert.equal(compareAngleCurves(
  [{timestamp:0,angle:90},{timestamp:1,angle:91}],
  [{timestamp:0,angle:80},{timestamp:1,angle:81}],
 ).comparable,false);
});
