import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePlayerCardRating, resolvePlayerCardTier, playerCardTierProgress } from './player-card.js';

test('la note de carte manuelle est prioritaire sur les bilans', () => {
  assert.equal(resolvePlayerCardRating({player_card_rating:88}, 62), 88);
  assert.equal(resolvePlayerCardRating({player_card_rating:null}, 62), 62);
});

test('le niveau manuel est partagé et prioritaire sur le niveau calculé', () => {
  assert.equal(resolvePlayerCardTier({player_card_tier:'gold'}, 60).id, 'gold');
  assert.equal(resolvePlayerCardTier({player_card_tier:null}, 92).id, 'gold');
  assert.equal(resolvePlayerCardTier({player_card_tier:null}, 80).id, 'silver');
});

test('les niveaux inconnus retombent sur le niveau calculé sans casser la carte', () => {
  assert.equal(resolvePlayerCardTier({player_card_tier:'custom'}, 96).id, 'platinum');
});

test('la progression reste bornée quand le coach force un niveau supérieur au score', () => {
  const tier = resolvePlayerCardTier({player_card_tier:'gold'}, 60);
  assert.deepEqual(playerCardTierProgress(tier, 60), {percent:0,points:0,total:5});
  assert.deepEqual(playerCardTierProgress(tier, 93), {percent:60,points:3,total:5});
});
