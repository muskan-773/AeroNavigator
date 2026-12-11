const AppError = require('../utils/AppError');

/**
 * Maps OpenSky's positional state-vector rows (a 2D array, field order fixed
 * by the REST contract) into snake_case objects the client can consume
 * directly. Kept as a pure module so it is trivially unit-testable.
 *
 * Index map (docs/free/states-response.rst):
 * 0 icao24, 1 callsign, 2 origin_country, 3 time_position, 4 last_contact,
 * 5 longitude, 6 latitude, 7 baro_altitude, 8 on_ground, 9 velocity,
 * 10 true_track, 11 vertical_rate, 12 sensors, 13 geo_altitude, 14 squawk,
 * 15 spi, 16 position_source, 17 category
 */
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function normalizeStateVector(row) {
  return {
    icao24: typeof row[0] === 'string' ? row[0] : null,
    callsign: typeof row[1] === 'string' ? row[1].trim() : null,
    originCountry: typeof row[2] === 'string' ? row[2] : null,
    timePosition: num(row[3]),
    lastContact: num(row[4]),
    longitude: num(row[5]),
    latitude: num(row[6]),
    baroAltitudeM: num(row[7]),
    onGround: row[8] === true,
    velocityMs: num(row[9]),
    trueTrackDeg: num(row[10]),
    verticalRateMs: num(row[11]),
    geoAltitudeM: num(row[13]),
    squawk: typeof row[14] === 'string' ? row[14] : null,
    spi: row[15] === true,
    positionSource: num(row[16]),
    category: num(row[17]),
  };
}

/**
 * @param {object} raw OpenSky /states/all payload: { time, states: any[][] }
 * @returns {{ time: number, flights: object[] }}
 * Rows without a usable position are dropped — nothing to render on a map.
 */
function normalizeStatesResponse(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.states)) {
    throw new AppError(502, 'Malformed response from OpenSky');
  }
  const flights = raw.states
    .filter((row) => Array.isArray(row) && Number.isFinite(row[5]) && Number.isFinite(row[6]))
    .map(normalizeStateVector);

  return {
    time: num(raw.time) ?? Math.floor(Date.now() / 1000),
    flights,
  };
}

module.exports = { normalizeStatesResponse, normalizeStateVector };
