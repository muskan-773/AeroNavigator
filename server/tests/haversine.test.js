const test = require('node:test');
const assert = require('node:assert/strict');

const { haversineKm } = require('../src/services/haversine');

const point = (latitude, longitude) => ({ latitude, longitude });

test('known great-circle distances land within 1%', () => {
  const jfk = point(40.6413, -73.7781);
  const lhr = point(51.47, -0.4543);
  const sfo = point(37.6213, -122.379);
  const nrt = point(35.772, 140.3929);
  const sin = point(1.3644, 103.9915);

  const cases = [
    [jfk, lhr, 5540], // New York – London
    [sfo, nrt, 8280], // San Francisco – Tokyo
    [lhr, sin, 10880], // London – Singapore
  ];
  for (const [a, b, expectedKm] of cases) {
    const actual = haversineKm(a, b);
    assert.ok(
      Math.abs(actual - expectedKm) / expectedKm < 0.01,
      `${a.latitude},${a.longitude}→${b.latitude},${b.longitude}: expected ~${expectedKm}, got ${actual.toFixed(0)}`
    );
  }
});

test('zero distance for identical points and symmetry across order', () => {
  const a = point(10.5, 20.25);
  const b = point(-33.2, 151.1);
  assert.equal(haversineKm(a, a), 0);
  assert.equal(haversineKm(a, b), haversineKm(b, a));
});

test('a degree of latitude is ~111 km', () => {
  const d = haversineKm(point(0, 0), point(1, 0));
  assert.ok(Math.abs(d - 111.2) < 0.5, `got ${d}`);
});

test('antipodal distance is half the Earth circumference', () => {
  const d = haversineKm(point(0, 0), point(0, 180));
  assert.ok(Math.abs(d - Math.PI * 6371) < 1);
});
