const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeStatesResponse, normalizeStateVector } = require('../src/services/flightNormalizer');
const AppError = require('../src/utils/AppError');

// Full-width sample row with every index present, in documented order.
const sampleRow = [
  '4b1815',            // 0 icao24
  'SWR52   ',          // 1 callsign (padded)
  'Switzerland',       // 2 origin_country
  1759300000,          // 3 time_position
  1759300005,          // 4 last_contact
  8.5411,              // 5 longitude
  47.4516,             // 6 latitude
  11277.6,             // 7 baro_altitude
  false,               // 8 on_ground
  231.5,               // 9 velocity (m/s)
  112.3,               // 10 true_track
  0.0,                 // 11 vertical_rate
  null,                // 12 sensors
  11500.2,             // 13 geo_altitude
  '1000',              // 14 squawk
  false,               // 15 spi
  0,                   // 16 position_source
  3,                   // 17 category
];

test('normalizeStateVector maps positional row to named fields', () => {
  const sv = normalizeStateVector(sampleRow);

  assert.equal(sv.icao24, '4b1815');
  assert.equal(sv.callsign, 'SWR52', 'callsign must be trimmed');
  assert.equal(sv.originCountry, 'Switzerland');
  assert.equal(sv.longitude, 8.5411);
  assert.equal(sv.latitude, 47.4516);
  assert.equal(sv.baroAltitudeM, 11277.6);
  assert.equal(sv.onGround, false);
  assert.equal(sv.velocityMs, 231.5);
  assert.equal(sv.trueTrackDeg, 112.3);
  assert.equal(sv.geoAltitudeM, 11500.2);
  assert.equal(sv.category, 3);
});

test('normalizeStatesResponse drops rows lacking a usable position', () => {
  const grounded = [...sampleRow];
  grounded[8] = true;
  const noPosition = [...sampleRow];
  noPosition[5] = null;
  noPosition[6] = null;

  const result = normalizeStatesResponse({
    time: 1759300000,
    states: [sampleRow, grounded, noPosition, 'garbage'],
  });

  assert.equal(result.time, 1759300000);
  assert.equal(result.flights.length, 2, 'keeps positioned rows (airborne + on-ground)');
  assert.ok(result.flights.every((f) => Number.isFinite(f.latitude) && Number.isFinite(f.longitude)));
});

test('normalizeStatesResponse fills time when upstream omits it', () => {
  const before = Math.floor(Date.now() / 1000);
  const result = normalizeStatesResponse({ states: [] });
  const after = Math.floor(Date.now() / 1000);
  assert.ok(result.time >= before && result.time <= after);
});

test('normalizeStatesResponse rejects malformed payloads with AppError 502', () => {
  for (const bad of [null, {}, { states: 'nope' }, { time: 1 }]) {
    assert.throws(() => normalizeStatesResponse(bad), (err) => err instanceof AppError && err.statusCode === 502);
  }
});

test('null fields stay null instead of becoming NaN or undefined', () => {
  const sparse = [...sampleRow];
  sparse[7] = null;
  sparse[9] = null;
  sparse[13] = null;
  sparse[1] = null;

  const sv = normalizeStateVector(sparse);
  assert.equal(sv.baroAltitudeM, null);
  assert.equal(sv.velocityMs, null);
  assert.equal(sv.geoAltitudeM, null);
  assert.equal(sv.callsign, null);
});
