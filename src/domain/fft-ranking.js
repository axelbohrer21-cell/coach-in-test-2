// Référentiel ordonné FFT : du classement le moins fort au plus fort.
// Les 40/2 et 40/1 sont inclus conformément aux niveaux de classement publiés par la FFT.
export const FFT_RANKINGS = Object.freeze([
  { value: 'NC', label: 'NC · Non classé' },
  { value: '40/2', label: '40/2' }, { value: '40/1', label: '40/1' }, { value: '40', label: '40' },
  { value: '30/5', label: '30/5' }, { value: '30/4', label: '30/4' }, { value: '30/3', label: '30/3' }, { value: '30/2', label: '30/2' },
  { value: '30/1', label: '30/1' }, { value: '30', label: '30' }, { value: '15/5', label: '15/5' }, { value: '15/4', label: '15/4' },
  { value: '15/3', label: '15/3' }, { value: '15/2', label: '15/2' }, { value: '15/1', label: '15/1' },
  { value: '15', label: '15' }, { value: '5/6', label: '5/6' }, { value: '4/6', label: '4/6' }, { value: '3/6', label: '3/6' },
  { value: '2/6', label: '2/6' }, { value: '1/6', label: '1/6' }, { value: '0', label: '0' },
  { value: '-2/6', label: '-2/6' }, { value: '-4/6', label: '-4/6' }, { value: '-15', label: '-15' }, { value: '-30', label: '-30' },
  { value: 'Promotion', label: 'Promotion' },
  ...Array.from({ length: 100 }, (_, index) => ({ value: 'N' + (index + 1), label: 'N' + (index + 1) }))
]);
const RANKING_INDEX = new Map(FFT_RANKINGS.map((ranking, index) => [ranking.value.toUpperCase(), index]));
const CARD_TIERS = Object.freeze({
  bronze: { id: 'bronze', name: 'Bronze', next: 'Argent', mark: 'I', minRank: 0, maxRank: 7 },
  silver: { id: 'silver', name: 'Argent', next: 'Or', mark: 'II', minRank: 8, maxRank: 11 },
  gold: { id: 'gold', name: 'Or', next: 'Platine', mark: 'III', minRank: 12, maxRank: 14 },
  platinum: { id: 'platinum', name: 'Platine', next: null, mark: 'IV', minRank: 15, maxRank: FFT_RANKINGS.length - 1 },
  unrated: { id: 'unrated', name: 'À classer', next: 'Bronze', mark: '—', minRank: null, maxRank: null }
});
export function normalizeFftRanking(value) {
  const ranking = String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!ranking || ['ND', 'NONDETERMINE', 'NON-DÉTERMINÉ', 'PROVISOIRE'].includes(ranking)) return null;
  if (ranking === 'NONCLASSE' || ranking === 'NON-CLASSE' || ranking === 'NC') return 'NC';
  if (ranking === 'PREMIERESERIE' || ranking === 'DEUXIEMESERIE') return 'Promotion';
  return RANKING_INDEX.has(ranking) ? ranking : null;
}
export function getFftRankingCard(value) {
  const ranking = normalizeFftRanking(value);
  if (!ranking) return { ranking: null, rankIndex: null, tier: CARD_TIERS.unrated, progress: 0 };
  const rankIndex = RANKING_INDEX.get(ranking);
  const tier = rankIndex <= 7 ? CARD_TIERS.bronze : rankIndex <= 11 ? CARD_TIERS.silver : rankIndex <= 14 ? CARD_TIERS.gold : CARD_TIERS.platinum;
  const progress = Math.round(((rankIndex - tier.minRank) / Math.max(1, tier.maxRank - tier.minRank)) * 100);
  return { ranking, rankIndex, tier, progress };
}
export const FFT_CARD_TIER_RULES = Object.freeze([
  { id: 'bronze', label: 'Bronze', from: 'NC', to: '30/2' },
  { id: 'silver', label: 'Argent', from: '30/1', to: '15/4' },
  { id: 'gold', label: 'Or', from: '15/3', to: '15/1' },
  { id: 'platinum', label: 'Platine', from: '15', to: 'Première série' }
]);
