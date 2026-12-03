const TIERS = Object.freeze({
  bronze: Object.freeze({ id:'bronze', name:'Bronze', next:'Argent', min:0, max:75, mark:'I' }),
  silver: Object.freeze({ id:'silver', name:'Argent', next:'Or', min:75, max:90, mark:'II' }),
  gold: Object.freeze({ id:'gold', name:'Or', next:'Platine', min:90, max:95, mark:'III' }),
  platinum: Object.freeze({ id:'platinum', name:'Platine', next:null, min:95, max:100, mark:'IV' })
});

export function resolvePlayerCardRating(profile = {}, derivedRating = null) {
  const manual = profile?.player_card_rating;
  if (manual !== null && manual !== undefined && manual !== '') {
    const value = Number(manual);
    if (Number.isInteger(value) && value >= 0 && value <= 100) return value;
  }
  if (derivedRating === null || derivedRating === undefined || derivedRating === '') return null;
  const value = Number(derivedRating);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null;
}

export function resolvePlayerCardTier(profile = {}, rating = null) {
  const selected = String(profile?.player_card_tier || '').trim().toLowerCase();
  if (Object.hasOwn(TIERS, selected)) return TIERS[selected];
  const value = rating === null || rating === undefined || rating === '' ? 0 : Number(rating);
  if (value >= 95) return TIERS.platinum;
  if (value >= 90) return TIERS.gold;
  if (value >= 75) return TIERS.silver;
  return TIERS.bronze;
}

export function playerCardTierProgress(tier, rating = null) {
  if (!tier?.next) return { percent:100, points:tier?.max-tier?.min || 0, total:tier?.max-tier?.min || 0 };
  const total = Math.max(1, Number(tier.max) - Number(tier.min));
  const score = rating === null || rating === undefined ? 0 : Number(rating);
  const points = Math.max(0, Math.min(total, score - Number(tier.min)));
  return { percent:Math.round(points / total * 100), points, total };
}

export const PLAYER_CARD_TIERS = TIERS;
