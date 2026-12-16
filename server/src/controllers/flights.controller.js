const AppError = require('../utils/AppError');
const { parseBboxQuery } = require('../utils/parseBboxQuery');
const openskyService = require('../services/opensky.service');

/**
 * GET /api/flights
 * Optional query params (all four together): lamin, lomin, lamax, lomax.
 * Optional: limit (1..2000, default 500) — response-size guard.
 */
async function getFlights(req, res) {
  const bbox = parseBboxQuery(req.query, { required: false, maxArea: 250 * 250 });
  const { limit } = req.query;

  let flightLimit = 500;
  if (limit !== undefined) {
    const parsed = Number(limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2000) {
      throw new AppError(400, 'limit must be an integer between 1 and 2000');
    }
    flightLimit = parsed;
  }

  const { time, flights, stale, cached } = await openskyService.getFlights(bbox);

  res.json({
    time,
    count: flights.length,
    returned: Math.min(flights.length, flightLimit),
    stale,
    cached,
    flights: flights.slice(0, flightLimit),
  });
}

module.exports = { getFlights };
