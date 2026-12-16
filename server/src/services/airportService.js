const airportsData = require('../data/airports.json');
const AppError = require('../utils/AppError');

/**
 * Static airport catalog (88 major world airports). Loaded once per process;
 * search is an in-memory substring match over IATA / city / name / country,
 * ranked so exact IATA and prefix matches float to the top.
 */
const AIRPORTS = airportsData.slice().sort((a, b) => a.iata.localeCompare(b.iata));
const BY_IATA = new Map(AIRPORTS.map((a) => [a.iata, a]));

function listAirports() {
  return AIRPORTS;
}

function findByIata(iata) {
  return BY_IATA.get(String(iata || '').trim().toUpperCase()) || null;
}

function searchAirports(query, limit = 10) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, 'limit must be an integer between 1 and 100');
  }
  const q = String(query || '').trim().toLowerCase();
  if (!q) return AIRPORTS.slice(0, limit);

  const scored = [];
  for (const airport of AIRPORTS) {
    const iata = airport.iata.toLowerCase();
    const city = airport.city.toLowerCase();
    const name = airport.name.toLowerCase();
    const country = airport.country.toLowerCase();
    if (iata === q) scored.push({ airport, rank: 0 });
    else if (iata.startsWith(q)) scored.push({ airport, rank: 1 });
    else if (city.startsWith(q)) scored.push({ airport, rank: 2 });
    else if (city.includes(q) || name.includes(q) || country.includes(q)) {
      scored.push({ airport, rank: 3 });
    }
  }

  return scored
    .sort((a, b) => a.rank - b.rank || a.airport.iata.localeCompare(b.airport.iata))
    .slice(0, limit)
    .map((s) => s.airport);
}

module.exports = { listAirports, findByIata, searchAirports };
