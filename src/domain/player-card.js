const AXES = Object.freeze([
  ["TECHNIQUE", "technical_score", "tec"],
  ["TACTIQUE", "tactical_score", "tac"],
  ["PHYSIQUE", "physical_score", "phy"],
  ["MENTAL", "mental_score", "men"]
]);
const TIERS = Object.freeze([
  { id: "bronze", name: "Bronze", next: "Argent", min: 0, max: 55, mark: "I" },
  { id: "silver", name: "Argent", next: "Or", min: 55, max: 70, mark: "II" },
  { id: "gold", name: "Or", next: "Platine", min: 70, max: 85, mark: "III" },
  { id: "platinum", name: "Platine", next: null, min: 85, max: 100, mark: "IV" }
]);
const TIER_BY_ID = new Map(TIERS.map(tier => [tier.id, tier]));
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

function validReportScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 20 ? number : null;
}
function validCardScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 100 ? Math.round(number) : null;
}
function reportTimestamp(report) {
  for (const key of ["evaluated_at", "created_at", "observation_date", "session_date"]) {
    const stamp = Date.parse(report?.[key] || "");
    if (Number.isFinite(stamp) && stamp > 0) return stamp;
  }
  return 0;
}
function tierForOverall(overall) {
  if (overall < 55) return TIERS[0];
  if (overall < 70) return TIERS[1];
  if (overall < 85) return TIERS[2];
  return TIERS[3];
}
function averageReportStats(reports) {
  return AXES.map(([label, key]) => {
    const scores = reports.map(report => validReportScore(report?.[key])).filter(value => value !== null);
    const average = scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null;
    return { label, value: average === null ? null : Math.round(average * 5), sourceCount: scores.length };
  });
}

/**
 * Résout une carte joueur partagée.
 * - Quand les métriques automatiques globales existent, elles priment sur les bilans
 *   chargés dans l'espace d'un coach. Une métrique globale explicitement nulle reste vide.
 * - Les surcharges manuelles ne remplacent que les champs qu'elles renseignent.
 * - Sans métriques globales, le repli historique calcule la moyenne des trois bilans récents.
 */
export function resolvePlayerCard(reports = [], settings = {}, profile = {}) {
  const recent = [...(reports || [])]
    .filter(Boolean)
    .sort((a, b) => reportTimestamp(b) - reportTimestamp(a))
    .slice(0, 3);

  const automaticStatsPresent = hasOwn(settings, "automatic_stats") && settings.automatic_stats !== null;
  const automaticOverallPresent = hasOwn(settings, "automatic_overall") && settings.automatic_overall !== undefined;
  const automaticTier = TIER_BY_ID.get(settings.automatic_tier) || null;
  const manualStats = settings.stats_override && typeof settings.stats_override === "object"
    ? settings.stats_override
    : {};
  const automaticStats = automaticStatsPresent && typeof settings.automatic_stats === "object"
    ? settings.automatic_stats
    : {};

  const fallbackStats = automaticStatsPresent
    ? AXES.map(([label, , key]) => ({
        label,
        value: validCardScore(automaticStats[key]),
        sourceCount: validCardScore(automaticStats[key]) === null ? 0 : 1
      }))
    : averageReportStats(recent);

  const stats = fallbackStats.map((item, index) => {
    const key = AXES[index][2];
    const manualValue = validCardScore(manualStats[key]);
    return manualValue === null
      ? item
      : { ...item, value: manualValue, sourceCount: 1, isManual: true };
  });

  const automaticValues = fallbackStats.map(item => item.value).filter(value => value !== null);
  const fallbackOverall = automaticValues.length
    ? Math.round(automaticValues.reduce((sum, value) => sum + value, 0) / automaticValues.length)
    : null;

  // Le palier et l'OVR manuels sont canoniquement stockés sur le profil joueur.
  // Les anciennes colonnes de player_card_settings sont volontairement ignorées.
  const manualOverall = validCardScore(profile.player_card_rating);
  const automaticOverall = automaticOverallPresent
    ? (settings.automatic_overall === null ? null : validCardScore(settings.automatic_overall))
    : null;
  const overall = manualOverall !== null
    ? manualOverall
    : automaticOverallPresent
      ? automaticOverall
      : fallbackOverall;

  const manualTier = TIER_BY_ID.get(profile.player_card_tier) || null;
  const tier = manualTier
    || (manualOverall !== null ? tierForOverall(manualOverall) : null)
    || automaticTier
    || (overall === null ? TIERS[0] : tierForOverall(overall));

  const progress = overall === null
    ? 0
    : tier.next
      ? Math.max(0, Math.min(100, ((overall - tier.min) / (tier.max - tier.min)) * 100))
      : 100;

  return {
    overall,
    tier,
    stats,
    progress,
    recentReports: recent,
    reportCount: recent.length,
    windowSize: 3,
    isTierManual: Boolean(manualTier),
    isOverallManual: manualOverall !== null,
    usesSharedMetrics: automaticStatsPresent || automaticOverallPresent || Boolean(automaticTier)
  };
}

export const PLAYER_CARD_TIERS = TIERS.map(({ id, name, min, max }) => ({ id, name, min, max }));
