import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePlayerCardRating, resolvePlayerCardTier, resolvePlayerCardStats, playerCardTierProgress } from './player-card.js';

test('la note manuelle est prioritaire, sinon la note automatique globale est utilisée', () => {
  assert.equal(resolvePlayerCardRating({player_card_rating:88}, 62, {automatic_overall:79}), 88);
  assert.equal(resolvePlayerCardRating({player_card_rating:null}, 62, {automatic_overall:79}), 79);
  assert.equal(resolvePlayerCardRating({player_card_rating:null}, 62, {}), 62);
  assert.equal(resolvePlayerCardRating({player_card_rating:null}, 62, {player_id:'player-1',automatic_overall:null}), null);
});

test('le niveau manuel est prioritaire, sinon le niveau automatique global est utilisé', () => {
  assert.equal(resolvePlayerCardTier({player_card_tier:'gold'}, 60, {automatic_tier:'platinum'}).id, 'gold');
  assert.equal(resolvePlayerCardTier({player_card_tier:null,player_card_rating:90}, 60, {automatic_tier:'gold'}).id, 'platinum');
  assert.equal(resolvePlayerCardTier({player_card_tier:null}, 79, {automatic_tier:'gold'}).id, 'gold');
  assert.equal(resolvePlayerCardTier({player_card_tier:null}, 80, {}).id, 'gold');
  assert.equal(resolvePlayerCardTier({player_card_tier:null}, 92, {}).id, 'platinum');
  assert.equal(resolvePlayerCardTier({player_card_tier:null}, 92, {player_id:'player-1',automatic_tier:null}).id, 'bronze');
});

test('les statistiques manuelles remplacent seulement les axes concernés', () => {
  assert.deepEqual(
    resolvePlayerCardStats(
      {player_id:'player-1',automatic_stats:{tec:85,tac:75,phy:73,men:83},stats_override:{tec:91,men:88}},
      {tec:10,tac:10,phy:10,men:10}
    ),
    {tec:91,tac:75,phy:73,men:88}
  );
  assert.deepEqual(resolvePlayerCardStats({player_id:'player-1',automatic_stats:{tec:85}}, {tec:10,tac:10,phy:10,men:10}), {tec:85,tac:null,phy:null,men:null});
});

test('les niveaux inconnus retombent sur le niveau automatique calculé sans casser la carte', () => {
  assert.equal(resolvePlayerCardTier({player_card_tier:'custom'}, 96, {automatic_tier:'gold'}).id, 'gold');
});

test('la progression reste bornée quand le coach force un niveau supérieur au score', () => {
  const tier = resolvePlayerCardTier({player_card_tier:'gold'}, 60);
  assert.deepEqual(playerCardTierProgress(tier, 60), {percent:0,points:0,total:15});
  assert.deepEqual(playerCardTierProgress(tier, 73), {percent:20,points:3,total:15});
});
