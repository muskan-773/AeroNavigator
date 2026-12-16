const axios = require('axios');

const env = require('../config/env');
const AppError = require('../utils/AppError');
const { cache } = require('./cache.service');
const { normalizeWeather } = require('./weatherNormalizer');
const { weatherPenalty } = require('./weatherPenalty');

/**
 * Coarse weather grids for the map overlay.
 *
 * One Open-Meteo request covers every point: their /forecast endpoint accepts
 * comma-separated latitude/longitude lists and returns one payload per
 * location, which keeps the overlay at a single upstream call per viewport
 * instead of N calls per N cells.
 *
 * Grid points are snapped to multiples of SNAP_DEG and derived deterministically
 * from the bbox + step, so two clients (or the same client re-panning) with
 * overlapping viewports hit the same cache keys. The point budget (≤100) is
 * enforced by widening the effective step rather than truncating mid-grid, so
 * grids degrade symmetrically instead of clustering in one corner.
 */
const GRID_TTL_SECONDS = 600; // 10 minutes
const MAX_POINTS = 100;
const SNAP_DEG = 0.5;
const MIN_STEP_DEG = 0.5;
const MAX_STEP_DEG = 30;
const REQUEST_TIMEOUT_MS = 20_000;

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

const snap = (value) => Math.round(value / SNAP_DEG) * SNAP_DEG;

/**
 * Pure geometry: bbox + requested step → snapped point list.
 */
function computeGridGeometry({ lamin, lomin, lamax, lomax }, stepDeg) {
  const requestedStep = Math.min(Math.max(stepDeg, MIN_STEP_DEG), MAX_STEP_DEG);

  let latStep = requestedStep;
  let lonStep = requestedStep;
  const naiveRows = Math.floor((lamax - lamin) / latStep) + 1;
  const naiveCols = Math.floor((lomax - lomin) / lonStep) + 1;
  if (naiveRows * naiveCols > MAX_POINTS) {
    const factor = Math.sqrt((naiveRows * naiveCols) / MAX_POINTS);
    latStep = snap(Math.max(requestedStep * factor, MIN_STEP_DEG));
    lonStep = latStep;
  }

  const seen = new Set();
  const points = [];
  for (let lat = lamin; lat <= lamax + 1e-9 && points.length < MAX_POINTS; lat += latStep) {
    for (let lon = lomin; lon <= lomax + 1e-9 && points.length < MAX_POINTS; lon += lonStep) {
      const latitude = snap(lat);
      const longitude = snap(lon);
      const key = `${latitude},${longitude}`;
      if (seen.has(key)) continue;
      seen.add(key);
      points.push({ latitude, longitude });
    }
  }
  return { latStep, lonStep, points };
}

function gridCacheKey(points) {
  // Points are already snapped, so this key is stable across pans that cover
  // the same cells — exactly the property that makes the TTL cache pay off.
  return `openmeteo:grid:${points.map((p) => `${p.latitude},${p.longitude}`).join('|')}`;
}

async function fetchGridRaw(points) {
  try {
    const res = await axios.get(`${env.openMeteo.baseUrl}/forecast`, {
      params: {
        latitude: points.map((p) => p.latitude).join(','),
        longitude: points.map((p) => p.longitude).join(','),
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
 * @param {object} bbox { lamin, lomin, lamax, lomax }
 * @param {number} stepDeg requested grid spacing in degrees
 * @returns {Promise<{count:number, latStep:number, lonStep:number, points:object[]}>}
 *   points: { latitude, longitude, weather, penalty }
 */
async function getWeatherGrid(bbox, stepDeg) {
  const geometry = computeGridGeometry(bbox, stepDeg);
  if (geometry.points.length === 0) {
    return { count: 0, latStep: geometry.latStep, lonStep: geometry.lonStep, points: [] };
  }

  const { value, stale, cached } = await cache.getOrSet(
    gridCacheKey(geometry.points),
    GRID_TTL_SECONDS,
    async () => {
      const raw = await fetchGridRaw(geometry.points);
      const locations = Array.isArray(raw) ? raw : [raw]; // multi-location responses are arrays
      return geometry.points.map((point, index) => {
        const location = locations[index];
        if (!location || !location.current) {
          return { latitude: point.latitude, longitude: point.longitude, weather: null, penalty: null };
        }
        const weather = normalizeWeather(location);
        return { latitude: point.latitude, longitude: point.longitude, weather, penalty: weatherPenalty(weather) };
      });
    }
  );

  return {
    count: value.length,
    latStep: geometry.latStep,
    lonStep: geometry.lonStep,
    stale,
    cached,
    points: value,
  };
}

module.exports = {
  getWeatherGrid,
  GRID_TTL_SECONDS,
  _internals: { computeGridGeometry, gridCacheKey, snap },
};
