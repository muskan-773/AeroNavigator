const test = require('node:test');
const assert = require('node:assert/strict');

const { computeFlightDiff, TRACKED_FIELDS } = require('../src/services/flightDiff');

const flight = (id, overrides = {}) => ({
  icao24: id,
  callsign: 'ABC123',
  originCountry: 'Testland',
  latitude: 47.1,
  longitude: 8.3,
  baroAltitudeM: 9000,
  onGround: false,
  velocityMs: 220,
  trueTrackDeg: 90,
  verticalRateMs: 0,
  geoAltitudeM: 9100,
  squawk: '1000',
  lastContact: 1759300000,
  ...overrides,
});

test('detects added and removed flights', () => {
  const prev = new Map([['a', flight('a')], ['b', flight('b')]]);
  const next = [flight('b'), flight('c')];

  const diff = computeFlightDiff(prev, next);

  assert.deepEqual(diff.added.map((f) => f.icao24), ['c']);
  assert.deepEqual(diff.updated, []);
  assert.deepEqual(diff.removed, ['a']);
});

test('reports a flight as updated only when a tracked field changes', () => {
  const prev = new Map([['a', flight('a')]]);
  const sameFlight = flight('a');
  const movedFlight = flight('a', { latitude: 47.2, lastContact: 1759300010 });

  assert.deepEqual(computeFlightDiff(prev, [sameFlight]).updated, []);
  assert.deepEqual(computeFlightDiff(prev, [movedFlight]).updated.map((f) => f.icao24), ['a']);
});

test('a change in an untracked field does not produce an update delta', () => {
  const prev = new Map([['a', flight('a')]]);
  // timePosition/spi/category are not tracked — no visible movement or state change.
  const next = [flight('a', { timePosition: 1759300009, spi: true, category: 3 })];

  const diff = computeFlightDiff(prev, next);
  assert.deepEqual(diff.updated, []);
  assert.deepEqual(diff.added, []);
  assert.deepEqual(diff.removed, []);
});

test('tracks exactly the fields the client renders', () => {
  assert.ok(TRACKED_FIELDS.includes('trueTrackDeg'));
  assert.ok(TRACKED_FIELDS.includes('callsign'));
  assert.ok(!TRACKED_FIELDS.includes('spi'));
});

test('skips malformed flight rows instead of throwing', () => {
  const prev = new Map();
  const diff = computeFlightDiff(prev, [flight('a'), null, { callsign: 'no-id' }]);
  assert.deepEqual(diff.added.map((f) => f.icao24), ['a']);
});

test('empty next snapshot removes everything', () => {
  const prev = new Map([['a', flight('a')], ['b', flight('b')]]);
  const diff = computeFlightDiff(prev, []);
  assert.deepEqual(diff.removed.sort(), ['a', 'b']);
});
