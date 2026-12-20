import test from "node:test";
import assert from "node:assert/strict";
import { TENNIS_STROKE_LIBRARY, TENNIS_STROKE_LIBRARY_VERSION, getTennisStrokeProfile, listTennisStrokeProfiles, buildStrokeMomentCandidates } from "./tennis-key-moments.js";

test("bibliothèque versionnée couvre les gestes principaux et leurs variantes", () => {
  assert.equal(TENNIS_STROKE_LIBRARY_VERSION, "1.0.0");
  for (const id of ["forehand","backhand_two_handed","backhand_one_handed","serve","volley_forehand","volley_backhand","smash","slice"]) {
    const profile=getTennisStrokeProfile(id);
    assert.ok(profile, id);
    assert.ok(profile.phases.length>=4, id);
    assert.ok(profile.phases.every(phase=>phase.id&&phase.label&&phase.cues.length&&phase.landmarks.length), id);
  }
  assert.ok(listTennisStrokeProfiles().length>=8);
});

test("contact is always represented as a candidate, never certified from pose alone", () => {
  for (const profile of Object.values(TENNIS_STROKE_LIBRARY)) {
    const contact=profile.phases.find(phase=>phase.id==="contact_window");
    if (contact) {
      assert.equal(contact.event,"contact_candidate");
      assert.match(contact.limitation,/balle-raquette/);
    }
  }
});

test("moment candidates are chronological, bounded, and explicitly provisional", () => {
  const frames=Array.from({length:31},(_,i)=>({timestamp:i/30,landmarks:[{x:.5,y:.5,visibility:.99}]}));
  const result=buildStrokeMomentCandidates("forehand",frames);
  assert.equal(result.length,TENNIS_STROKE_LIBRARY.forehand.phases.length);
  assert.ok(result.every(item=>item.candidate_only&&item.confidence===0&&item.evidence_status==="temporal_prior_only"));
  assert.ok(result.every((item,i)=>i===0||item.timestamp>=result[i-1].timestamp));
  assert.equal(buildStrokeMomentCandidates("unknown",frames).length,0);
  assert.equal(buildStrokeMomentCandidates("serve",[]).length,0);
});
