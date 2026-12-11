const AppError = require('../utils/AppError');
const openskyService = require('../services/opensky.service');

/**
 * GET /api/flights
 * Optional query params (all four together): lamin, lomin, lamax, lomax.
 * Optional: limit (1..2000, default 500) — response-size guard.
 */
async function getFlights(req, res) {
  const { lamin, lomin, lamax, lomax, limit } = req.query;

  let bbox = null;
  const bboxKeys = [lamin, lomin, lamax, lomax];
  if (bboxKeys.some((v) => v !== undefined)) {
    if (bboxKeys.some((v) => v === undefined)) {
      throw new AppError(400, 'Provide all four bbox params: lamin, lomin, lamax, lomax');
    }
    const nums = bboxKeys.map(Number);
    if (nums.some((n) => !Number.isFinite(n))) {
      throw new AppError(400, 'bbox params must be numeric');
    }
    const [laMin, loMin, laMax, loMax] = nums;
    if (laMin >= laMax || loMin >= loMax) {
      throw new AppError(400, 'bbox min values must be strictly less than max values');
    }
    if (laMin < -90 || laMax > 90 || loMin < -180 || loMax > 180) {
      throw new AppError(400, 'bbox out of range');
    }
    const area = (laMax - laMin) * (loMax - loMin);
    if (area > 250 * 250) {
      throw new AppError(400, 'bbox too large; query a smaller region');
    }
    bbox = { lamin: laMin, lomin: loMin, lamax: laMax, lomax: loMax };
  }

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
