const routePlannerService = require('../services/routePlanner.service');
const persistence = require('../services/persistence.service');
const AppError = require('../utils/AppError');

/**
 * POST /api/routes/plan  { origin, destination, weatherWeight? }
 * Returns the A* route over the airport waypoint graph, weather-adjusted
 * cost, and the direct great-circle comparison.
 */
async function planRoute(req, res) {
  const { origin, destination } = req.body || {};

  if (typeof origin !== 'string' || origin.trim().length < 3) {
    throw new AppError(400, 'origin must be a 3-letter IATA code');
  }
  if (typeof destination !== 'string' || destination.trim().length < 3) {
    throw new AppError(400, 'destination must be a 3-letter IATA code');
  }
  if (origin.trim().length !== 3 || destination.trim().length !== 3) {
    throw new AppError(400, 'IATA codes are exactly three letters');
  }
  if (!/^[A-Za-z]{3}$/.test(origin.trim()) || !/^[A-Za-z]{3}$/.test(destination.trim())) {
    throw new AppError(400, 'IATA codes must be alphabetic');
  }

  const result = await routePlannerService.planRouteWithWeather({
    origin,
    destination,
    weatherWeight: req.body.weatherWeight,
  });

  // Best-effort ledger entry; skipped silently when persistence is disabled
  // or the write fails, so planning never breaks because of history.
  await persistence.recordHistory(
    'route-plan',
    `${result.path[0]}->${result.path[result.path.length - 1]} w=${result.weatherWeight} (${result.distanceKm}km)`
  );

  res.json(result);
}

module.exports = { planRoute };
