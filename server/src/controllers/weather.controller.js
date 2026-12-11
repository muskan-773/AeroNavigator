const AppError = require('../utils/AppError');
const weatherService = require('../services/weather.service');

/**
 * GET /api/weather?latitude=&longitude=
 * Both required, validated, in geographic ranges.
 */
async function getWeather(req, res) {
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

  const { weather, stale, cached } = await weatherService.getWeather(lat, lon);

  res.json({ latitude: lat, longitude: lon, stale, cached, weather });
}

module.exports = { getWeather };
