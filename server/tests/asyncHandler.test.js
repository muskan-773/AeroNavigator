const test = require('node:test');
const assert = require('node:assert/strict');

const asyncHandler = require('../src/middleware/asyncHandler');

test('forwards rejected async handler errors to next()', async () => {
  const boom = new Error('async failure');
  const wrapped = asyncHandler(async () => {
    throw boom;
  });

  const seen = [];
  await wrapped({}, {}, (err) => seen.push(err));

  assert.equal(seen.length, 1);
  assert.equal(seen[0], boom);
});

test('returns handler result as resolved promise for sync handlers', async () => {
  const wrapped = asyncHandler((req, res) => res.send('ok'));
  const res = { send: (v) => ({ sent: v }) };
  const result = await wrapped({}, res, () => assert.fail('next must not be called'));
  assert.deepEqual(result, { sent: 'ok' });
});
