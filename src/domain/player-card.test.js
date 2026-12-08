import test from "node:test";
import assert from "node:assert/strict";
import {resolvePlayerCard} from "./player-card.js";
test("carte joueur : palier automatique partagé",()=>{const c=resolvePlayerCard([{evaluated_at:"2026-12-01",technical_score:14,tactical_score:14,physical_score:14,mental_score:14}]);assert.equal(c.overall,70);assert.equal(c.tier.id,"gold");assert.deepEqual(c.stats.map(x=>x.value),[70,70,70,70]);});
test("carte joueur : palier et OVR modifiables par le coach",()=>{const c=resolvePlayerCard([{technical_score:10,tactical_score:10,physical_score:10,mental_score:10}],{}, {player_card_tier:"gold",player_card_rating:88});assert.equal(c.overall,88);assert.equal(c.tier.id,"gold");assert.equal(c.isTierManual,true);assert.equal(c.isOverallManual,true);});
test("carte joueur : axes manuels et automatiques combinés",()=>{const c=resolvePlayerCard([{technical_score:12,tactical_score:10,physical_score:8,mental_score:6}],{stats_override:{tec:95,phy:77}});assert.deepEqual(c.stats.map(x=>x.value),[95,50,77,30]);});
test("carte joueur : valeurs invalides ignorées",()=>{const c=resolvePlayerCard([{technical_score:12,tactical_score:12,physical_score:12,mental_score:12}],{tier:"invalid",overall_override:140,stats_override:{tec:-1}},{player_card_tier:"invalid",player_card_rating:140});assert.equal(c.overall,60);assert.equal(c.tier.id,"silver");assert.equal(c.stats[0].value,60);});

test("carte joueur : les statistiques automatiques partagées priment sur les suivis propres au coach",()=>{
  const local=[{technical_score:8,tactical_score:8,physical_score:8,mental_score:8}];
  const shared={automatic_overall:82,automatic_tier:"gold",automatic_stats:{tec:90,tac:80,phy:75,men:85}};
  const c=resolvePlayerCard(local,shared);
  assert.equal(c.overall,82);
  assert.equal(c.tier.id,"gold");
  assert.deepEqual(c.stats.map(x=>x.value),[90,80,75,85]);
});

test("carte joueur : une métrique globale vide ne retombe pas sur les données privées d’un coach",()=>{
  const local=[{technical_score:18,tactical_score:18,physical_score:18,mental_score:18}];
  const shared={automatic_overall:null,automatic_tier:"bronze",automatic_stats:{}};
  const c=resolvePlayerCard(local,shared);
  assert.equal(c.overall,null);
  assert.equal(c.tier.id,"bronze");
  assert.deepEqual(c.stats.map(x=>x.value),[null,null,null,null]);
});

test("carte joueur : le palier automatique suit la note globale manuelle si aucun palier n’est imposé",()=>{
  const c=resolvePlayerCard([],{automatic_overall:70,automatic_tier:"gold",automatic_stats:{}},{player_card_rating:95});
  assert.equal(c.overall,95);
  assert.equal(c.tier.id,"platinum");
});
