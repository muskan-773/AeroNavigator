const AppError = require('../utils/AppError');

/**
 * Maps an Open-Meteo /v1/forecast payload (current + first visibility hour)
 * into the flat weather object used by the client panel and, in Phase 5, by
 * the route planner's weather penalty function. Pure module → unit-testable.
 */
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function normalizeWeather(raw) {
  if (!raw || typeof raw !== 'object' || !raw.current || typeof raw.current !== 'object') {
    throw new AppError(502, 'Malformed response from Open-Meteo');
  }
  const current = raw.current;

  // Visibility is an hourly variable; we requested forecast_hours=1 so the
  // first entry is the nearest-hour estimate.
  const visibilityM = raw.hourly && Array.isArray(raw.hourly.visibility)
    ? num(raw.hourly.visibility[0])
    : null;

  return {
    time: typeof current.time === 'string' ? current.time : null,
    temperatureC: num(current.temperature_2m),
    humidityPct: num(current.relative_humidity_2m),
    precipitationMm: num(current.precipitation),
    weatherCode: num(current.weather_code),
    cloudCoverPct: num(current.cloud_cover),
    windSpeedKmh: num(current.wind_speed_10m),
    windDirectionDeg: num(current.wind_direction_10m),
    windGustKmh: num(current.wind_gusts_10m),
    visibilityM,
    units: raw.current_units || {},
  };
}

module.exports = { normalizeWeather };
