const axios = require('axios');

const env = require('../config/env');
const AppError = require('../utils/AppError');
const { cache } = require('./cache.service');
const { normalizeWeather } = require('./weatherNormalizer');

/**
 * Open-Meteo current-conditions service. Keyless API; we still cache because
 * the route planner (Phase 5) will sample many waypoints and must not turn
 * each A* evaluation into a network round trip.
 *
 * Visibility is only published as an hourly variable, so we request exactly
 * one forecast hour alongside `current` and read the first entry.
 */
const WEATHER_TTL_SECONDS = 300; // 5 min: current conditions change slowly
const REQUEST_TIMEOUT_MS = 10000;
const COORDINATE_PRECISION = 2; // ~1 km — collapses nearby queries into one key

const CURRENT_FIELDS = [
  'temperature_2m',
  'relative_humidity_2m',
  'precipitation',
  'weather_code',
  'cloud_cover',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
].join(',');

function cacheKey(latitude, longitude) {
  return `openmeteo:current:${latitude.toFixed(COORDINATE_PRECISION)}:${longitude.toFixed(COORDINATE_PRECISION)}`;
}

async function fetchWeatherRaw(latitude, longitude) {
  try {
    const res = await axios.get(`${env.openMeteo.baseUrl}/forecast`, {
      params: {
        latitude,
        longitude,
        current: CURRENT_FIELDS,
        hourly: 'visibility',
        forecast_hours: 1,
      },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return res.data;
  } catch (err) {
    const status = err.response?.status;
    if (err.code === 'ECONNABORTED' || status >= 500 || !status) {
      throw new AppError(503, 'Open-Meteo is unavailable');
    }
    throw new AppError(502, `Open-Meteo request failed (${status || err.code})`);
  }
}

/**
 * @returns {Promise<{weather: object, stale: boolean, cached: boolean}>}
 */
async function getWeather(latitude, longitude) {
  const { value, stale, cached } = await cache.getOrSet(
    cacheKey(latitude, longitude),
    WEATHER_TTL_SECONDS,
    async () => normalizeWeather(await fetchWeatherRaw(latitude, longitude))
  );
  return { weather: value, stale, cached };
}

module.exports = { getWeather, WEATHER_TTL_SECONDS, _internals: { cacheKey } };
