const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeWeather } = require('../src/services/weatherNormalizer');
const AppError = require('../src/utils/AppError');

const raw = {
  latitude: 51.47,
  longitude: -0.45,
  current: {
    time: '2026-12-11T11:00',
    temperature_2m: 7.4,
    relative_humidity_2m: 82,
    precipitation: 0.2,
    weather_code: 61,
    cloud_cover: 90,
    wind_speed_10m: 21.6,
    wind_direction_10m: 250,
    wind_gusts_10m: 43.2,
  },
  current_units: { temperature_2m: '°C', wind_speed_10m: 'km/h' },
  hourly: { time: ['2026-12-11T11:00'], visibility: [9500] },
};

test('maps current conditions and first-hour visibility into a flat object', () => {
  const w = normalizeWeather(raw);

  assert.equal(w.time, '2026-12-11T11:00');
  assert.equal(w.temperatureC, 7.4);
  assert.equal(w.humidityPct, 82);
  assert.equal(w.precipitationMm, 0.2);
  assert.equal(w.weatherCode, 61);
  assert.equal(w.cloudCoverPct, 90);
  assert.equal(w.windSpeedKmh, 21.6);
  assert.equal(w.windDirectionDeg, 250);
  assert.equal(w.windGustKmh, 43.2);
  assert.equal(w.visibilityM, 9500);
  assert.equal(w.units.wind_speed_10m, 'km/h');
});

test('missing hourly visibility degrades to null, not a throw', () => {
  const w = normalizeWeather({ ...raw, hourly: undefined });
  assert.equal(w.visibilityM, null);
  assert.equal(w.temperatureC, 7.4);
});

test('missing/null numeric fields map to null', () => {
  const sparse = {
    current: {
      time: '2026-12-11T11:00',
      temperature_2m: null,
      wind_speed_10m: 'NaN-guard',
      precipitation: 0,
    },
  };
  const w = normalizeWeather(sparse);
  assert.equal(w.temperatureC, null);
  assert.equal(w.windSpeedKmh, null);
  assert.equal(w.precipitationMm, 0);
});

test('rejects payloads without a current block with AppError 502', () => {
  for (const bad of [null, {}, { hourly: {} }, { current: 'nope' }]) {
    assert.throws(() => normalizeWeather(bad), (err) => err instanceof AppError && err.statusCode === 502);
  }
});
