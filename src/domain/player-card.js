const TIERS = Object.freeze({
  bronze: Object.freeze({ id:'bronze', name:'Bronze', next:'Argent', min:0, max:55, mark:'I' }),
  silver: Object.freeze({ id:'silver', name:'Argent', next:'Or', min:55, max:70, mark:'II' }),
  gold: Object.freeze({ id:'gold', name:'Or', next:'Platine', min:70, max:85, mark:'III' }),
  platinum: Object.freeze({ id:'platinum', name:'Platine', next:null, min:85, max:100, mark:'IV' })
});

const validRating = value => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 100 ? number : null;
};

export function resolvePlayerCardRating(profile = {}, derivedRating = null, settings = {}) {
  const manual = validRating(profile?.player_card_rating);
  if (manual !== null) return manual;
  const automatic = validRating(settings?.automatic_overall);
  if (automatic !== null) return automatic;
  return settings?.player_id ? null : validRating(derivedRating);
}

export function resolvePlayerCardTier(profile = {}, rating = null, settings = {}) {
  const selected = String(profile?.player_card_tier || '').trim().toLowerCase();
  if (Object.hasOwn(TIERS, selected)) return TIERS[selected];
  const manualRating = validRating(profile?.player_card_rating);
  const automatic = String(settings?.automatic_tier || '').trim().toLowerCase();
  if (manualRating === null && Object.hasOwn(TIERS, automatic)) return TIERS[automatic];
  const value = manualRating ?? (rating === null || rating === undefined || rating === '' ? null : Number(rating));
  if (value === null && settings?.player_id) return TIERS.bronze;
  if ((value ?? 0) >= 85) return TIERS.platinum;
  if ((value ?? 0) >= 70) return TIERS.gold;
  if ((value ?? 0) >= 55) return TIERS.silver;
  return TIERS.bronze;
}

export function resolvePlayerCardStats(settings = {}, fallback = {}) {
  const automatic = settings?.automatic_stats && typeof settings.automatic_stats === 'object' ? settings.automatic_stats : {};
  const overrides = settings?.stats_override && typeof settings.stats_override === 'object' ? settings.stats_override : {};
  return Object.fromEntries(['tec','tac','phy','men'].map(key => {
    const value = validRating(overrides[key]) ?? validRating(automatic[key]) ?? (settings?.player_id ? null : validRating(fallback[key]));
    return [key, value];
  }));
}

export function playerCardTierProgress(tier, rating = null) {
  if (!tier?.next) return { percent:100, points:tier?.max-tier?.min || 0, total:tier?.max-tier?.min || 0 };
  const total = Math.max(1, Number(tier.max) - Number(tier.min));
  const score = rating === null || rating === undefined ? 0 : Number(rating);
  const points = Math.max(0, Math.min(total, score - Number(tier.min)));
  return { percent:Math.round(points / total * 100), points, total };
}

export const PLAYER_CARD_TIERS = TIERS;
