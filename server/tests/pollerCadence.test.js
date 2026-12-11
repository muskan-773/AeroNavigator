const test = require('node:test');
const assert = require('node:assert/strict');

const {
  _internals: { computePollIntervalMs },
} = require('../src/services/flightPoller.service');

const DAY_MS = 86_400_000;

test('anonymous budget yields a long, quota-safe cadence', () => {
  // 400 credits/day * 0.9 safety / 4 credits per global poll = 90 polls/day.
  const interval = computePollIntervalMs({ authenticated: false, overrideMs: null });
  assert.equal(interval, Math.round(DAY_MS / 90));
  assert.ok(interval >= 15 * 60 * 1000, 'anonymous cadence must be minutes, not seconds');
});

test('authenticated budget yields a near-realtime cadence', () => {
  // 4,000 credits/day * 0.9 / 4 = 900 polls/day.
  const interval = computePollIntervalMs({ authenticated: true, overrideMs: null });
  assert.equal(interval, Math.round(DAY_MS / 900));
  assert.ok(interval < 2 * 60 * 1000);
});

test('explicit override wins and is clamped to sane bounds', () => {
  assert.equal(computePollIntervalMs({ authenticated: false, overrideMs: 30_000 }), 30_000);
  assert.equal(computePollIntervalMs({ authenticated: true, overrideMs: 1_000 }), 10_000); // min clamp
  assert.equal(computePollIntervalMs({ authenticated: true, overrideMs: 99 * DAY_MS }), 60 * 60 * 1000); // max clamp
});
