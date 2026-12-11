import test from "node:test";
import assert from "node:assert/strict";
import {getFftRankingCard, FFT_RANKINGS} from "./fft-ranking.js";
test("référentiel FFT : ordre complet des classements",()=>{assert.equal(FFT_RANKINGS[0].value,"NC");assert.equal(FFT_RANKINGS[1].value,"40/2");assert.equal(FFT_RANKINGS[2].value,"40/1");assert.equal(FFT_RANKINGS.at(-1).value,"N100");});
test("Bronze : NC à 30/2 inclus",()=>{for(const r of ["NC","40/2","40/1","40","30/5","30/4","30/3","30/2"])assert.equal(getFftRankingCard(r).tier.id,"bronze",r);});
test("Argent : 30/1 à 15/4 inclus",()=>{for(const r of ["30/1","30","15/5","15/4"])assert.equal(getFftRankingCard(r).tier.id,"silver",r);});
test("Or : 15/3 à 15/1 inclus",()=>{for(const r of ["15/3","15/2","15/1"])assert.equal(getFftRankingCard(r).tier.id,"gold",r);});
test("Platine : 15 et tous les classements supérieurs",()=>{for(const r of ["15","5/6","4/6","3/6","2/6","1/6","0","-2/6","-4/6","-15","-30","Promotion","N1","N100"])assert.equal(getFftRankingCard(r).tier.id,"platinum",r);});
test("un classement absent ou ND n'est pas assimilé à NC",()=>{for(const r of ["","ND","Non déterminé","Provisoire","inconnu"])assert.equal(getFftRankingCard(r).tier.id,"unrated",r);});
