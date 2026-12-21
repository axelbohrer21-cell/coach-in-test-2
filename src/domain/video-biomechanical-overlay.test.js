import test from "node:test";
import assert from "node:assert/strict";
import {buildBiomechanicalOverlay} from "./video-biomechanical-overlay.js";
const pose=()=>Array.from({length:33},(_,i)=>({x:i/40,y:i/45,visibility:.9}));
test("construit automatiquement des points nommés et segments depuis MediaPipe",()=>{
 const result=buildBiomechanicalOverlay(pose(),{left_elbow:121,right_knee:143});
 assert.equal(result.available,true);
 assert.ok(result.points.some(p=>p.name==="left_shoulder"));
 assert.ok(result.segments.some(s=>s.from==="left_shoulder"&&s.to==="left_elbow"));
 assert.ok(result.angles.some(a=>a.name==="left_elbow"&&a.value_deg===121));
 assert.equal(result.coordinate_system,"normalized_image_2d");
});
test("omet les articulations sous le seuil de visibilité",()=>{
 const landmarks=pose();landmarks[15].visibility=.1;
 const result=buildBiomechanicalOverlay(landmarks,{});
 assert.ok(!result.points.some(p=>p.name==="left_wrist"));
 assert.ok(!result.segments.some(s=>s.to==="left_wrist"));
});
test("retourne une structure indisponible si le squelette est incomplet",()=>{
 const result=buildBiomechanicalOverlay([],{});assert.equal(result.available,false);assert.deepEqual(result.points,[]);
});
test("n'invente pas les angles absents",()=>{
 const result=buildBiomechanicalOverlay(pose(),{left_elbow:null});
 assert.equal(result.angles.length,0);
});
