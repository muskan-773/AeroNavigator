const NodeCache = require('node-cache');

/**
 * Thin wrapper around node-cache providing the three behaviors the data
 * services rely on:
 *
 * 1. TTL get/set — keeps us inside OpenSky/Open-Meteo rate limits.
 * 2. Single-flight getOrSet — concurrent requests for the same key share one
 *    upstream call instead of stampeding the API (cache-miss thundering herd).
 * 3. Stale-on-error fallback — if the upstream call fails but we hold a value
 *    from a previous cycle, we serve it flagged `stale: true` rather than 500.
 *
 * Values are stored with useClones:false (no deep-copy on read) because
 * services treat cached payloads as read-only.
 */
class CacheService {
  constructor({ stdTtl = 0, checkperiod = 60 } = {}) {
    this.store = new NodeCache({ stdTtl, checkperiod, useClones: false });
    /** Last successful value per key, kept even after TTL expiry. */
    this.lastGood = new Map();
    /** In-flight producer promises per key (single-flight dedupe). */
    this.inflight = new Map();
  }

  get(key) {
    return this.store.get(key);
  }

  set(key, value, ttlSeconds) {
    this.store.set(key, value, ttlSeconds);
  }

  del(key) {
    this.store.del(key);
    this.lastGood.delete(key);
  }

  async getOrSet(key, ttlSeconds, producer) {
    const hit = this.store.get(key);
    if (hit !== undefined) {
      return { value: hit, stale: false, cached: true };
    }

    let promise = this.inflight.get(key);
    const joinedInflight = Boolean(promise);
    if (!promise) {
      promise = (async () => {
        const value = await producer();
        this.store.set(key, value, ttlSeconds);
        this.lastGood.set(key, { value, savedAt: Date.now() });
        return { value, stale: false, cached: false };
      })();
      this.inflight.set(key, promise);
      // Never leave a dangling entry; errors propagate to awaiters below.
      promise.catch(() => {}).finally(() => this.inflight.delete(key));
    }

    try {
      const result = await promise;
      // Callers that joined an in-flight producer (rather than starting one
      // or hitting the cache) are flagged so callers/logs can tell the
      // thundering-herd dedupe apart from an ordinary miss.
      return joinedInflight ? { ...result, shared: true } : result;
    } catch (err) {
      const staleEntry = this.lastGood.get(key);
      if (staleEntry) {
        console.warn(`[cache] upstream error for ${key}; serving stale value from ${new Date(staleEntry.savedAt).toISOString()}`);
        return { value: staleEntry.value, stale: true, cached: true };
      }
      throw err;
    }
  }

  stats() {
    const s = this.store.getStats();
    return {
      keys: this.store.keys().length,
      hits: s.hits,
      misses: s.misses,
      lastGoodCount: this.lastGood.size,
      inflightCount: this.inflight.size,
    };
  }
}

/** App-wide singleton; one process, one cache. */
const cache = new CacheService();

module.exports = { CacheService, cache };
