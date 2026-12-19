import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCustomAngle2D, buildCustomAngleSeries, summarizeCustomAngleSeries } from './video-custom-angles.js';
const point=(x,y,visibility=1)=>({x,y,visibility});
test('custom angle uses the second selected joint as vertex',()=>{
  assert.equal(calculateCustomAngle2D(point(0,0),point(1,0),point(1,1)),90);
});
test('custom angle rejects hidden or degenerate joints',()=>{
  assert.equal(calculateCustomAngle2D(point(0,0),point(1,0,.1),point(1,1)),null);
  assert.equal(calculateCustomAngle2D(point(1,1),point(1,1),point(2,2)),null);
});
test('custom angle series is chronological and omits unavailable frames',()=>{
  const frames=[
    {timestamp:2,landmarks:[point(0,0),point(1,0),point(1,1)]},
    {timestamp:1,landmarks:[point(0,0),point(1,0),point(1,1)]},
    {timestamp:3,landmarks:[point(0,0),point(1,0,.1),point(1,1)]}
  ];
  assert.deepEqual(buildCustomAngleSeries(frames,[0,1,2]),[{timestamp:1,angle:90},{timestamp:2,angle:90}]);
});
test('custom angle series rejects duplicate joint selections',()=>{
  assert.deepEqual(buildCustomAngleSeries([], [4,4,8]),[]);
});
test('custom angle summary reports min max mean and valid sample count',()=>{
  assert.deepEqual(summarizeCustomAngleSeries([{angle:80},{angle:100},{angle:90}]),{min:80,max:100,mean:90,samples:3});
  assert.equal(summarizeCustomAngleSeries([{angle:null}]),null);
});
