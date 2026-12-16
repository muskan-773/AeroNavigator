const AppError = require('../utils/AppError');
const { parseBboxQuery } = require('../utils/parseBboxQuery');
const weatherService = require('../services/weather.service');
const weatherGridService = require('../services/weatherGrid.service');
const { weatherPenalty } = require('../services/weatherPenalty');

function requirePoint(req) {
  const { latitude, longitude } = req.query;
  if (latitude === undefined || longitude === undefined) {
    throw new AppError(400, 'latitude and longitude are required query params');
  }
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new AppError(400, 'latitude and longitude must be numeric');
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new AppError(400, 'latitude/longitude out of range');
  }
  return { lat, lon };
}

/**
 * GET /api/weather?latitude=&longitude=
 * Point conditions; response includes the derived weather penalty so the
 * client never duplicates the scoring formula.
 */
async function getWeather(req, res) {
  const { lat, lon } = requirePoint(req);

  const { weather, stale, cached } = await weatherService.getWeather(lat, lon);

  res.json({
    latitude: lat,
    longitude: lon,
    stale,
    cached,
    weather,
    penalty: weatherPenalty(weather),
  });
}

/**
 * GET /api/weather/grid?lamin&lomin&lamax&lomax&step
 * Snapped coarse grid over the viewport; one Open-Meteo multi-location call.
 */
async function getWeatherGrid(req, res) {
  const bbox = parseBboxQuery(req.query, { required: true });

  let step = 5;
  if (req.query.step !== undefined) {
    const parsed = Number(req.query.step);
    if (!Number.isFinite(parsed) || parsed < 0.1 || parsed > 30) {
      throw new AppError(400, 'step must be a number of degrees between 0.1 and 30');
    }
    step = parsed;
  }

  const grid = await weatherGridService.getWeatherGrid(bbox, step);

  res.json({
    bbox,
    step,
    count: grid.count,
    latStep: grid.latStep,
    lonStep: grid.lonStep,
    stale: grid.stale,
    cached: grid.cached,
    points: grid.points,
  });
}

module.exports = { getWeather, getWeatherGrid };
