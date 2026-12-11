const test = require('node:test');
const assert = require('node:assert/strict');

const { CacheService } = require('../src/services/cache.service');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('set/get round-trips a value', () => {
  const cache = new CacheService();
  cache.set('k', { a: 1 }, 60);
  assert.deepEqual(cache.get('k'), { a: 1 });
});

test('getOrSet caches producer result until TTL expiry', async () => {
  const cache = new CacheService();
  let calls = 0;
  const produce = async () => {
    calls += 1;
    return { value: calls };
  };

  const first = await cache.getOrSet('k', 60, produce);
  assert.equal(first.cached, false);
  const second = await cache.getOrSet('k', 60, produce);
  assert.equal(second.cached, true);
  assert.equal(calls, 1, 'producer must run only once on a cache hit');

  const shortTtl = new CacheService();
  let n = 0;
  await shortTtl.getOrSet('exp', 0.05, async () => ++n);
  await sleep(120); // let the TTL lapse
  await shortTtl.getOrSet('exp', 0.05, async () => ++n);
  assert.equal(n, 2, 'producer must run again after TTL expiry');
});

test('getOrSet dedupes concurrent misses into a single producer call', async () => {
  const cache = new CacheService();
  let calls = 0;
  const produce = async () => {
    calls += 1;
    await sleep(50);
    return { ok: true };
  };

  const results = await Promise.all([
    cache.getOrSet('herd', 60, produce),
    cache.getOrSet('herd', 60, produce),
    cache.getOrSet('herd', 60, produce),
  ]);

  assert.equal(calls, 1, 'concurrent misses share one in-flight producer');
  assert.ok(results.every((r) => r.value.ok));
  assert.equal(results.filter((r) => r.shared).length, 2, 'two callers joined the in-flight producer');
  assert.ok(results.every((r) => !r.stale));
});

test('getOrSet serves stale value when the producer fails after a success', async () => {
  const cache = new CacheService();
  await cache.getOrSet('k', 0.05, async () => ({ payload: 'good' }));
  await sleep(120); // TTL expires, lastGood retained

  const result = await cache.getOrSet('k', 60, async () => {
    throw new Error('upstream exploded');
  });

  assert.equal(result.stale, true);
  assert.equal(result.value.payload, 'good');
});

test('getOrSet rethrows when the producer fails and no stale value exists', async () => {
  const cache = new CacheService();
  await assert.rejects(
    cache.getOrSet('k', 60, async () => {
      throw new Error('boom');
    }),
    /boom/
  );
});

test('stats reflects keys and inflight state', async () => {
  const cache = new CacheService();
  cache.set('a', 1, 60);
  assert.equal(cache.stats().keys, 1);
  const p = cache.getOrSet('b', 60, async () => {
    await sleep(30);
    return 2;
  });
  assert.equal(cache.stats().inflightCount, 1);
  await p;
  assert.equal(cache.stats().inflightCount, 0);
});
