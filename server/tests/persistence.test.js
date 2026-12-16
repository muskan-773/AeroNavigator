const test = require('node:test');
const assert = require('node:assert/strict');

const { savedRouteCreate, historyRecord } = require('../src/validation/schemas');
const SavedRoute = require('../src/models/SavedRoute');
const SearchHistory = require('../src/models/SearchHistory');
const persistence = require('../src/services/persistence.service');
const AppError = require('../src/utils/AppError');

const validResult = {
  path: ['LHR', 'JFK'],
  distanceKm: 5540,
  adjustedCostKm: 6100,
  directKm: 5540,
  detourKm: 0,
  durationHours: 6.5,
  directDurationHours: 6.5,
  waypoints: [{ iata: 'LHR' }, { iata: 'JFK' }],
  segments: [{ from: 'LHR', to: 'JFK' }],
  weatherUsed: true,
  cruiseKmh: 850,
};

const validSavedRoute = {
  name: 'Atlantic shuttle',
  origin: 'lhr',
  destination: 'JFK',
  weatherWeight: 1,
  result: validResult,
};

test('saved-route schema accepts a valid payload and normalizes IATA codes', () => {
  const parsed = savedRouteCreate.parse(validSavedRoute);
  assert.equal(parsed.origin, 'LHR');
  assert.equal(parsed.destination, 'JFK');
  assert.equal(parsed.weatherWeight, 1);
  assert.equal(parsed.result.path[0], 'LHR');
  assert.equal(parsed.result.cruiseKmh, 850, 'passthrough fields survive');
});

test('saved-route schema rejects malformed payloads', () => {
  const bad = [
    { ...validSavedRoute, name: '  ' }, // empty after trim
    { ...validSavedRoute, name: 'x'.repeat(81) },
    { ...validSavedRoute, origin: 'LH' },
    { ...validSavedRoute, destination: 'LHRA' },
    { ...validSavedRoute, weatherWeight: 99 },
    { ...validSavedRoute, weatherWeight: 'high' },
    { ...validSavedRoute, result: { path: ['LHR'] } }, // missing planner fields
    { origin: 'LHR', destination: 'JFK', result: validResult }, // missing name
    null,
  ];
  for (const payload of bad) {
    assert.equal(savedRouteCreate.safeParse(payload).success, false, JSON.stringify(payload).slice(0, 60));
  }
});

test('saved-route schema defaults weatherWeight when omitted', () => {
  const { weatherWeight, ...rest } = validSavedRoute;
  assert.equal(savedRouteCreate.parse(rest).weatherWeight, 1);
});

test('history schema accepts both types and rejects bad ones', () => {
  assert.equal(historyRecord.parse({ type: 'route-plan', query: 'JFK->SIN w=2' }).type, 'route-plan');
  assert.equal(historyRecord.parse({ type: 'flight-search', query: 'callsign=BAW' }).type, 'flight-search');
  for (const bad of [
    { type: 'other', query: 'x' },
    { type: 'route-plan', query: '' },
    { type: 'route-plan', query: 'x'.repeat(301) },
    { query: 'x' },
    { type: 'route-plan' },
  ]) {
    assert.equal(historyRecord.safeParse(bad).success, false);
  }
});

test('SavedRoute model enforces field constraints', () => {
  const schema = SavedRoute.schema;
  assert.equal(schema.path('name').isRequired, true);
  assert.equal(schema.path('origin').options.uppercase, true);
  assert.equal(schema.path('weatherWeight').options.min, 0);
  assert.equal(schema.path('weatherWeight').options.max, 5);
  assert.ok(schema.path('result'), 'result snapshot path exists');
});

test('SearchHistory model has both history types and TTL retention', () => {
  const schema = SearchHistory.schema;
  const enumValues = schema.path('type').enumValues;
  assert.deepEqual([...enumValues].sort(), ['flight-search', 'route-plan']);

  const ttlIndex = schema.indexes().find(
    (index) => index[0] && index[0].createdAt === 1 && index[1] && index[1].expireAfterSeconds
  );
  assert.ok(ttlIndex, 'createdAt TTL index must exist');
  assert.equal(ttlIndex[1].expireAfterSeconds, persistence._internals.HISTORY_TTL_DAYS * 24 * 60 * 60);
});

test('persistence retention caps are bounded', () => {
  assert.equal(persistence._internals.HISTORY_CAP, 200);
  assert.equal(persistence._internals.SAVED_ROUTES_CAP, 50);
  assert.ok(persistence._internals.HISTORY_TTL_DAYS >= 7);
});

test('guard maps availability to a clean 503 and stays silent when enabled', () => {
  const disabled = persistence._internals.buildGuard(false, 'Persistence unavailable');
  assert.throws(() => disabled(), (err) => err instanceof AppError && err.statusCode === 503);

  const enabled = persistence._internals.buildGuard(true);
  assert.doesNotThrow(() => enabled());
});

test('persistence reports disabled without a configured connection', () => {
  // Tests run with no MONGO_URI and no live mongoose connection.
  assert.equal(persistence.isPersistenceEnabled(), false);
});
