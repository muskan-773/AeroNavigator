const test = require('node:test');
const assert = require('node:assert/strict');

const {
  GRID_TTL_SECONDS,
  _internals: { computeGridGeometry, gridCacheKey },
} = require('../src/services/weatherGrid.service');

const bbox = { lamin: 45, lomin: 5, lamax: 50, lomax: 12 };

test('grid points are snapped to half-degree coordinates', () => {
  const { points } = computeGridGeometry(bbox, 1.7);
  assert.ok(points.length > 1);
  for (const p of points) {
    assert.equal(Math.round(p.latitude * 2) / 2, p.latitude, `lat ${p.latitude} not snapped`);
    assert.equal(Math.round(p.longitude * 2) / 2, p.longitude, `lon ${p.longitude} not snapped`);
  }
});

test('same bbox + step always yields the identical point set and cache key', () => {
  const a = computeGridGeometry(bbox, 2.5);
  const b = computeGridGeometry(bbox, 2.5);
  assert.deepEqual(a.points, b.points);
  assert.equal(gridCacheKey(a.points), gridCacheKey(b.points));
});

test('points lie inside the requested bbox', () => {
  const { points } = computeGridGeometry(bbox, 2);
  for (const p of points) {
    assert.ok(p.latitude >= bbox.lamin && p.latitude <= bbox.lamax, `lat ${p.latitude} outside bbox`);
    assert.ok(p.longitude >= bbox.lomin && p.longitude <= bbox.lomax, `lon ${p.longitude} outside bbox`);
  }
});

test('point budget is enforced by widening the step, never by truncating a corner', () => {
  // World-ish box with a tiny step would naively need thousands of points.
  const world = { lamin: -80, lomin: -170, lamax: 80, lomax: 170 };
  const { points, latStep, lonStep } = computeGridGeometry(world, 0.5);

  assert.ok(points.length <= 100, `expected <=100 points, got ${points.length}`);
  assert.ok(latStep > 0.5 && lonStep > 0.5, 'step should have been widened for the huge viewport');
  // Coverage must still span the box: extremes present within one step.
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  assert.ok(Math.min(...lats) - world.lamin <= latStep + 1e-9, 'grid misses the southern edge');
  assert.ok(world.lamax - Math.max(...lats) <= latStep + 1e-9, 'grid misses the northern edge');
  assert.ok(Math.min(...lons) - world.lomin <= lonStep + 1e-9, 'grid misses the western edge');
  assert.ok(world.lomax - Math.max(...lons) <= lonStep + 1e-9, 'grid misses the eastern edge');
});

test('duplicate snapped coordinates are deduplicated', () => {
  const { points } = computeGridGeometry({ lamin: 47.1, lomin: 9.9, lamax: 47.4, lomax: 10.2 }, 0.5);
  const keys = new Set(points.map((p) => `${p.latitude},${p.longitude}`));
  assert.equal(keys.size, points.length);
});

test('step is clamped to the documented bounds', () => {
  assert.equal(computeGridGeometry(bbox, 0.05).latStep, 0.5); // min clamp
  assert.equal(computeGridGeometry(bbox, 500).latStep, 30); // max clamp
});

test('grid responses are cached for ten minutes', () => {
  assert.equal(GRID_TTL_SECONDS, 600);
});
