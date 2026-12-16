const axios = require('axios');

const env = require('../config/env');
const AppError = require('../utils/AppError');
const { cache } = require('./cache.service');
const { normalizeWeather } = require('./weatherNormalizer');
const { weatherPenalty } = require('./weatherPenalty');

/**
 * Node weather for the route planner.
 *
 * Chosen strategy (README documents the trade-off): fetch weather for every
 * graph node ONCE per planning request via Open-Meteo's multi-location
 * support — a single upstream call for ~90 coordinates — and cache the whole
 * penalty map for 10 minutes, so subsequent plans (weight tweaks, other
 * origin/destination pairs) cost zero additional requests. The alternative,
 * fetching midpoint weather per expanded A* edge, would issue one batched
 * call per expansion round, serialize the search around network latency,
 * and re-fetch overlapping edges across plans.
 *
 * Endpoint-penalty averaging over per-edge midpoints is the approximation we
 * pay for that: acceptable because consecutive graph hops are short relative
 * to weather-system scale.
 */
const NODES_TTL_SECONDS = 600;
const REQUEST_TIMEOUT_MS = 25_000;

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

function nodesCacheKey(iatas) {
  return `openmeteo:routenodes:${iatas.length}:${iatas.slice().sort().join('|')}`;
}

async function fetchNodePenaltiesRaw(airports) {
  try {
    const res = await axios.get(`${env.openMeteo.baseUrl}/forecast`, {
      params: {
        latitude: airports.map((a) => a.latitude).join(','),
        longitude: airports.map((a) => a.longitude).join(','),
        current: CURRENT_FIELDS,
        hourly: 'visibility',
        forecast_hours: 1,
      },
      timeout: REQUEST_TIMEOUT_MS,
    });

    const locations = Array.isArray(res.data) ? res.data : [res.data];
    const penalties = {};
    for (let i = 0; i < airports.length; i += 1) {
      const location = locations[i];
      if (!location || !location.current) {
        penalties[airports[i].iata] = 0;
        continue;
      }
      penalties[airports[i].iata] = weatherPenalty(normalizeWeather(location));
    }
    return penalties;
  } catch (err) {
    const status = err.response?.status;
    if (err.code === 'ECONNABORTED' || status >= 500 || !status) {
      throw new AppError(503, 'Open-Meteo is unavailable');
    }
    throw new AppError(502, `Open-Meteo request failed (${status || err.code})`);
  }
}

/**
 * @param {object[]} airports graph nodes (iata + coordinates)
 * @returns {Promise<{penalties: Map<string, number>, weatherUsed: boolean, cached: boolean}>}
 *   Falls back to an all-zero penalty map flagged weatherUsed:false when the
 *   upstream is unavailable, so planning degrades to pure-distance routing
 *   instead of failing the request.
 */
async function getNodePenalties(airports) {
  const iatas = airports.map((a) => a.iata);
  try {
    const { value, cached } = await cache.getOrSet(
      nodesCacheKey(iatas),
      NODES_TTL_SECONDS,
      async () => fetchNodePenaltiesRaw(airports)
    );
    return { penalties: new Map(Object.entries(value)), weatherUsed: true, cached };
  } catch (err) {
    console.warn(`[route-weather] falling back to zero penalties: ${err.message}`);
    return { penalties: new Map(), weatherUsed: false, cached: false };
  }
}

module.exports = { getNodePenalties, NODES_TTL_SECONDS, _internals: { nodesCacheKey } };
