import test from "node:test";
import assert from "node:assert/strict";
import {buildBiomechanicalToolPlan, listBiomechanicalStrokeMatrix} from "./video-biomechanical-decision.js";

test("choisit des outils de rotation pour le coup droit sans prétendre mesurer la 3D",()=>{
 const plan=buildBiomechanicalToolPlan({strokeType:"forehand",criterionLabel:"Rotation du bassin",capture:{shouldersVisible:true,hipsVisible:true}});
 assert.equal(plan.problem_id,"rotation_sequence");
 assert.ok(plan.primary_tools.includes("arrows"));
 assert.ok(plan.primary_tools.includes("timeline"));
 assert.equal(plan.coach_confirmation_required,true);
 assert.match(plan.cautions.join(" "),/2D/);
});
test("bloque les angles si le triplet articulaire ou la vue manque",()=>{
 const plan=buildBiomechanicalToolPlan({strokeType:"serve",criterionLabel:"Flexion des jambes",capture:{requiredJointTripletVisible:true,cameraView:"unknown"}});
 assert.equal(plan.annotations.find(x=>x.tool==="joint_angle").reliability,"indicative_only");
});
test("ne simule pas le suivi de balle et de raquette pour le contact",()=>{
 const plan=buildBiomechanicalToolPlan({strokeType:"forehand",criterionLabel:"Hauteur du point de contact",capture:{poseAvailable:true}});
 assert.equal(plan.status,"partial_capture");
 assert.ok(plan.missing_evidence.includes("ball"));
 assert.ok(plan.missing_evidence.includes("racket"));
 assert.ok(plan.blocked.some(x=>x.tool==="distance"));
});
test("autorise une mesure de distance seulement comme ratio image sans calibration",()=>{
 const plan=buildBiomechanicalToolPlan({strokeType:"backhand",criterionLabel:"Distance par rapport à la balle",capture:{}});
 assert.equal(plan.annotations.find(x=>x.tool==="distance").reliability,"blocked");
 assert.ok(plan.missing_evidence.includes("ball"));
});
test("exige un suivi raquette pour l'orientation de raquette en volée",()=>{
 const plan=buildBiomechanicalToolPlan({strokeType:"volley",criterionLabel:"Position de la raquette",capture:{}});
 assert.equal(plan.status,"partial_capture");
 assert.equal(plan.annotations.find(x=>x.tool==="racket_axis").enabled,false);
});
test("demande une clarification si le critère est trop vague",()=>{
 const plan=buildBiomechanicalToolPlan({strokeType:"serve",criterionLabel:"Technique"});
 assert.equal(plan.status,"coach_clarification_required");
 assert.deepEqual(plan.primary_tools,["freeze_frame","coach_observation"]);
});
test("n'autorise le timing fin qu'avec fréquence suffisante et horodatages fiables",()=>{
 const coarse=buildBiomechanicalToolPlan({strokeType:"return",criterionLabel:"Déclenchement / split-step",capture:{timestampsReliable:true,fps:30}});
 const fine=buildBiomechanicalToolPlan({strokeType:"return",criterionLabel:"Déclenchement / split-step",capture:{timestampsReliable:true,fps:120}});
 assert.equal(coarse.annotations.find(x=>x.tool==="foot_contact_timeline").reliability,"coarse_timing_only");
 assert.equal(fine.annotations.find(x=>x.tool==="foot_contact_timeline").reliability,"coach_review");
});

test("matrice biomécanique couvre les huit gestes et les sept familles d'indicateurs",()=>{
 const matrix=listBiomechanicalStrokeMatrix();
 assert.equal(matrix.length,8);
 for(const stroke of matrix){
  assert.equal(stroke.criteria.length,7);
  assert.ok(stroke.criteria.every(item=>item.problem_id && item.tools.length && item.required_evidence.length && item.guidance.length>20));
 }
});
test("chaque protocole conserve le geste, les précautions et la validation coach",()=>{
 for(const strokeType of ["serve","forehand","backhand","volley","return","footwork","slice","smash"]){
  const plan=buildBiomechanicalToolPlan({strokeType,criterionLabel:"Rotation du bassin",capture:{shouldersVisible:true,hipsVisible:true}});
  assert.equal(plan.stroke_confirmation_required,undefined);
  assert.equal(plan.coach_confirmation_required,true);
  assert.ok(plan.stroke_specific_guidance.length>20);
  assert.ok(plan.cautions.length>0);
 }
});
test("les protocoles de contact ne deviennent jamais une détection de contact automatique",()=>{
 for(const strokeType of ["serve","forehand","backhand","volley","return","slice","smash"]){
  const plan=buildBiomechanicalToolPlan({strokeType,criterionLabel:"Point de frappe",capture:{poseAvailable:true,ballTracked:false,racketTracked:false}});
  assert.notEqual(plan.status,"ready_for_coach_review");
  assert.ok(plan.missing_evidence.includes("ball"));
  assert.ok(plan.missing_evidence.includes("racket"));
  assert.equal(plan.coach_confirmation_required,true);
 }
});
