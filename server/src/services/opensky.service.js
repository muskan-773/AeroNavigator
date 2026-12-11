const axios = require('axios');

const env = require('../config/env');
const AppError = require('../utils/AppError');
const TokenManager = require('./tokenManager');
const { cache } = require('./cache.service');
const { normalizeStatesResponse } = require('./flightNormalizer');

/**
 * OpenSky /states/all access with caching and quota awareness.
 *
 * Quota model (docs/free/rest.rst): credits are bucketed per endpoint family,
 * anonymous tier = 400 credits/day for /states/*; a /states/all query costs
 * 1–4 credits depending on bounding-box area (global = 4). 429 responses carry
 * X-Rate-Limit-Retry-After-Seconds. Our countermeasures: 10s TTL cache keyed by
 * quantized bbox, anonymous fall-back when credentials are absent, and 429
 * propagation as a clean AppError so controllers can inform the client.
 */
const FLIGHTS_TTL_SECONDS = 10;
const REQUEST_TIMEOUT_MS = 15000;

const tokenManager = new TokenManager({
  tokenUrl: env.opensky.tokenUrl,
  clientId: env.opensky.clientId,
  clientSecret: env.opensky.clientSecret,
});

function bboxCacheKey(bbox) {
  // Quantize to 0.1° so near-identical viewports share one cache entry
  // instead of minting a key per pan pixel.
  return ['lamin', 'lomin', 'lamax', 'lomax']
    .map((k) => bbox[k].toFixed(1))
    .join(',');
}

async function authHeaders() {
  const token = await tokenManager.getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function mapAxiosError(err) {
  const status = err.response?.status;
  if (status === 429) {
    const retryAfter = Number(err.response.headers?.['x-rate-limit-retry-after-seconds']);
    return new AppError(429, 'OpenSky rate limit reached', {
      retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : null,
    });
  }
  if (status === 401 && tokenManager.isEnabled) {
    tokenManager.invalidate();
    return new AppError(502, 'OpenSky authentication failed');
  }
  if (err.code === 'ECONNABORTED' || status >= 500 || !status) {
    return new AppError(503, 'OpenSky is unavailable');
  }
  return new AppError(502, `OpenSky request failed (${status || err.code})`);
}

async function fetchStatesRaw(bbox) {
  const params = bbox
    ? { lamin: bbox.lamin, lomin: bbox.lomin, lamax: bbox.lamax, lomax: bbox.lomax }
    : {};

  try {
    const res = await axios.get(`${env.opensky.baseUrl}/states/all`, {
      params,
      headers: await authHeaders(),
      timeout: REQUEST_TIMEOUT_MS,
    });

    const remaining = remainingCreditsFrom(res.headers);
    if (remaining !== null) console.log(`[opensky] credits remaining: ${remaining}`);
    return res.data;
  } catch (err) {
    throw mapAxiosError(err);
  }
}

function remainingCreditsFrom(headers) {
  const value = Number(headers?.['x-rate-limit-remaining']);
  return Number.isFinite(value) ? value : null;
}

/**
 * @param {?object} bbox { lamin, lomin, lamax, lomax } or null for global.
 * @returns {Promise<{time:number, flights:object[], stale:boolean, cached:boolean}>}
 */
async function getFlights(bbox = null) {
  const key = `opensky:states:${bbox ? bboxCacheKey(bbox) : 'global'}`;
  const { value, stale, cached } = await cache.getOrSet(key, FLIGHTS_TTL_SECONDS, async () => {
    const raw = await fetchStatesRaw(bbox);
    return normalizeStatesResponse(raw);
  });
  return { ...value, stale, cached };
}

module.exports = { getFlights, FLIGHTS_TTL_SECONDS, _internals: { bboxCacheKey, mapAxiosError } };
