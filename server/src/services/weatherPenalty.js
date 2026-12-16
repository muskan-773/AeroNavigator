/**
 * Weather penalty — a single 0..1 "how bad is it to fly through here" score.
 * Phase 4 uses it to color the overlay; Phase 5 reuses it as the weather term
 * of A* edge costs, so it lives here as a pure, unit-tested function rather
 * than inside either consumer.
 *
 * Formula (weights sum to 1):
 *
 *   penalty = 0.35·wind  + 0.20·gust + 0.20·precip + 0.15·vis + 0.10·code
 *
 * Component scores, each clamped to [0, 1]:
 * - wind:   sustained wind_speed_10m / 60 km/h        (60 km/h ≈ operational max)
 * - gust:   wind_gusts_10m / 100 km/h                 (100 km/h gusts ≈ severe)
 * - precip: precipitation mm per hour / 10 mm/h       (10 mm/h ≈ heavy rain)
 * - vis:    (10000 m − visibility) / 9500 m          (≥10 km → 0, ≤500 m → ~1)
 * - code:   WMO weather-code severity ladder (see codeSeverity)
 *
 * Missing-data policy: absent wind/gust/precip/code values contribute 0
 * (optimistic-neutral — Open-Meteo normally reports all of them); a missing
 * visibility contributes 0.5 (pessimistic-neutral, since unknown visibility
 * is the riskier assumption for aviation).
 */
const WIND_SPEED_MAX_KMH = 60;
const GUST_MAX_KMH = 100;
const PRECIPITATION_MAX_MM = 10;
const VISIBILITY_REFERENCE_M = 10_000;
const VISIBILITY_FLOOR_M = 500;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const ratio = (value, max) => clamp01(value / max);

/**
 * WMO weather-code severity (0..1). Rain/snow/Thunder codes ramp with
 * intensity; codes outside the table (clear, cloudy, fog handled by `vis`)
 * score 0.
 */
function codeSeverity(code) {
  if (!Number.isFinite(code)) return 0;
  if (code >= 95) return 1; // thunderstorm (95..99)
  if (code === 85 || code === 86) return 0.9; // heavy snow showers
  if (code >= 71 && code <= 77) return 0.8; // snowfall
  if (code === 45 || code === 48) return 0.9; // fog — also reflected in visibility
  if (code === 82) return 0.7; // violent rain showers
  if (code >= 65 && code <= 67) return 0.75; // heavy rain / freezing rain
  if (code >= 61 && code <= 63) return 0.6; // rain, moderate
  if (code >= 56 && code <= 57) return 0.6; // freezing drizzle
  if (code >= 51 && code <= 55) return 0.3; // drizzle
  if (code >= 80 && code <= 81) return 0.5; // rain showers
  return 0;
}

function visibilityScore(visibilityM) {
  if (visibilityM == null || !Number.isFinite(visibilityM)) return 0.5;
  return clamp01((VISIBILITY_REFERENCE_M - Math.max(visibilityM, VISIBILITY_FLOOR_M)) / (VISIBILITY_REFERENCE_M - VISIBILITY_FLOOR_M));
}

/**
 * @param {object} weather normalized Open-Meteo payload (see
 *   services/weatherNormalizer): windSpeedKmh, windGustKmh, precipitationMm,
 *   visibilityM, weatherCode.
 * @returns {number} penalty in [0, 1], rounded to 4 decimals for stable
 *   comparisons in tests and route-cost hashing.
 */
function weatherPenalty(weather = {}) {
  const wind = ratio(weather.windSpeedKmh ?? 0, WIND_SPEED_MAX_KMH);
  const gust = ratio(weather.windGustKmh ?? 0, GUST_MAX_KMH);
  const precip = ratio(weather.precipitationMm ?? 0, PRECIPITATION_MAX_MM);
  const vis = visibilityScore(weather.visibilityM);
  const code = codeSeverity(weather.weatherCode);

  const penalty =
    0.35 * wind + 0.2 * gust + 0.2 * precip + 0.15 * vis + 0.1 * code;
  return Math.round(clamp01(penalty) * 10_000) / 10_000;
}

module.exports = { weatherPenalty, codeSeverity, visibilityScore };
