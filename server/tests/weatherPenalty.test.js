const test = require('node:test');
const assert = require('node:assert/strict');

const {
  weatherPenalty,
  codeSeverity,
  visibilityScore,
} = require('../src/services/weatherPenalty');

const calm = {
  windSpeedKmh: 5,
  windGustKmh: 8,
  precipitationMm: 0,
  visibilityM: 20000,
  weatherCode: 0,
};

test('calm, clear, high-visibility weather scores near zero', () => {
  const p = weatherPenalty(calm);
  assert.ok(p >= 0 && p <= 0.05, `expected ~0, got ${p}`);
});

test('severe storm conditions score high', () => {
  const p = weatherPenalty({
    windSpeedKmh: 70,
    windGustKmh: 110,
    precipitationMm: 14,
    visibilityM: 400,
    weatherCode: 95,
  });
  assert.ok(p > 0.85 && p <= 1, `expected near-max penalty, got ${p}`);
});

test('penalty stays within [0, 1] for absurd inputs', () => {
  const p = weatherPenalty({
    windSpeedKmh: 1e6, windGustKmh: 1e6, precipitationMm: 1e6,
    visibilityM: -50, weatherCode: 99,
  });
  assert.equal(p, 1);
  assert.equal(weatherPenalty({}), weatherPenalty({}));
});

test('each component contributes independently and monotonically', () => {
  // Neutral baseline: every component at zero contribution (missing numerics
  // are neutral-zero; clear code; 20 km visibility) so single-field changes
  // isolate one component's exact weight.
  const neutral = {
    windSpeedKmh: null, windGustKmh: null, precipitationMm: null,
    visibilityM: 20000, weatherCode: 0,
  };
  assert.equal(weatherPenalty(neutral), 0);

  assert.equal(weatherPenalty({ ...neutral, windSpeedKmh: 60 }), 0.35);
  assert.equal(weatherPenalty({ ...neutral, windGustKmh: 100 }), 0.2);
  assert.equal(weatherPenalty({ ...neutral, precipitationMm: 10 }), 0.2);
  assert.equal(weatherPenalty({ ...neutral, visibilityM: 500 }), 0.15);
  assert.equal(weatherPenalty({ ...neutral, weatherCode: 95 }), 0.1);

  assert.ok(weatherPenalty({ ...neutral, windSpeedKmh: 30 }) < weatherPenalty({ ...neutral, windSpeedKmh: 60 }));
  assert.ok(weatherPenalty({ ...neutral, visibilityM: 5000 }) < weatherPenalty({ ...neutral, visibilityM: 500 }));
});

test('missing visibility is pessimistic-neutral, other missing fields are neutral-zero', () => {
  // visibility null → vis score 0.5 → contributes 0.15 * 0.5 = 0.075
  assert.equal(weatherPenalty({}), 0.075);
  assert.equal(weatherPenalty({ windSpeedKmh: null, precipitationMm: null }), 0.075);
});

test('visibility score anchors behave as documented', () => {
  assert.equal(visibilityScore(20000), 0); // ≥10 km is clean
  assert.equal(visibilityScore(10000), 0);
  assert.equal(visibilityScore(500), 1); // floor
  assert.equal(visibilityScore(null), 0.5); // unknown
  assert.ok(visibilityScore(3000) > visibilityScore(8000));
});

test('WMO code severity ladder is ordered by danger', () => {
  assert.ok(codeSeverity(95) > codeSeverity(75)); // thunderstorm > snowfall
  assert.ok(codeSeverity(75) > codeSeverity(65)); // snowfall > heavy rain
  assert.ok(codeSeverity(65) > codeSeverity(61)); // heavy rain > moderate rain
  assert.ok(codeSeverity(61) > codeSeverity(51)); // rain > drizzle
  assert.ok(codeSeverity(51) > codeSeverity(1)); // anything > clear
  assert.equal(codeSeverity(undefined), 0);
});
