const airportService = require('../services/airportService');
const AppError = require('../utils/AppError');

/**
 * GET /api/airports?q=&limit=
 * Search over the static catalog (IATA / city / name / country substrings,
 * exact-IATA and prefix ranked first). Without `q`, returns the catalog.
 */
async function getAirports(req, res) {
  let limit = 100;
  if (req.query.limit !== undefined) {
    const parsed = Number(req.query.limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      throw new AppError(400, 'limit must be an integer between 1 and 100');
    }
    limit = parsed;
  }

  const airports = airportService.searchAirports(req.query.q, limit);
  res.json({ count: airports.length, total: airportService.listAirports().length, airports });
}

module.exports = { getAirports };
