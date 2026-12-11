const env = require('../config/env');
const openskyService = require('./opensky.service');
const { computeFlightDiff } = require('./flightDiff');
const { ALL_ROOM, cellForFlight } = require('./flightCells');

/**
 * Live flight pipeline.
 *
 * Poll loop: fetch a global snapshot from the OpenSky service (which caches
 * for 10s and tracks quota), diff it against the previously emitted snapshot,
 * and emit deltas — grouped per grid-cell room so each client only receives
 * flights inside its viewport, plus a flights:all room for clients zoomed out
 * past the room cap.
 *
 * Cadence is derived from the daily credit budget: /states/all costs 4 credits
 * globally, anonymous tier has 400/day, authenticated 4,000/day. Spending at
 * 90% of the budget yields ~90 polls/day anonymous (~16 min apart) and ~900
 * polls/day authenticated (~96 s apart). OPENSKY_POLL_INTERVAL_MS overrides.
 *
 * When no sockets are connected the loop idles (no upstream spend). A client
 * subscribing while no snapshot exists yet (fresh boot, idle loop) primes one
 * on demand through the same cached fetch, so first paint never waits a full
 * cadence. On 429 we back off for retryAfterSeconds + margin; other upstream
 * failures back off 2x cadence, capped at 10 minutes.
 */
const COST_PER_POLL_CREDITS = 4;
const DAILY_CREDITS_ANONYMOUS = 400;
const DAILY_CREDITS_AUTHENTICATED = 4000;
const BUDGET_SAFETY_FACTOR = 0.9;
const MIN_INTERVAL_MS = 10_000;
const MAX_INTERVAL_MS = 60 * 60 * 1000;
const IDLE_RECHECK_MS = 5_000;
const SNAPSHOT_CAP = 2500;
const BACKOFF_429_MARGIN_SECONDS = 15;
const BACKOFF_ERROR_CAP_MS = 10 * 60 * 1000;

const state = {
  io: null,
  timer: null,
  primePromise: null,
  snapshot: new Map(), // icao24 -> flight (last emitted)
  snapshotTime: null,
  pollIntervalMs: null,
  nextPollAtMs: null,
  lastUpdateAtMs: null,
  paused: false,
  lastError: null,
};

const clampInterval = (ms) => Math.min(Math.max(ms, MIN_INTERVAL_MS), MAX_INTERVAL_MS);

function computePollIntervalMs({ authenticated = openskyService.isAuthenticated(), overrideMs = env.opensky.pollIntervalMs } = {}) {
  if (overrideMs) return clampInterval(overrideMs);
  const dailyCredits = authenticated ? DAILY_CREDITS_AUTHENTICATED : DAILY_CREDITS_ANONYMOUS;
  const pollsPerDay = (dailyCredits * BUDGET_SAFETY_FACTOR) / COST_PER_POLL_CREDITS;
  return clampInterval(Math.round(86_400_000 / pollsPerDay));
}

function schedule(delayMs = state.pollIntervalMs) {
  clearTimeout(state.timer);
  state.timer = setTimeout(tick, delayMs);
}

/**
 * One fetch/diff/emit cycle. Shared by the interval loop and on-demand
 * snapshot priming; the 10s upstream cache makes an extra priming call free
 * if it races a scheduled poll.
 */
async function runCycle() {
  const { time, flights, stale } = await openskyService.getFlights(null);
  const diff = computeFlightDiff(state.snapshot, flights);

  if (diff.added.length || diff.updated.length || diff.removed.length) {
    emitDelta(state.io, diff, time);
  }

  state.snapshot = new Map(flights.map((f) => [f.icao24, f]));
  state.snapshotTime = time;
  state.lastUpdateAtMs = Date.now();
  if (stale) {
    state.lastError = { statusCode: null, message: 'serving stale upstream snapshot', at: new Date().toISOString() };
  }
}

async function tick() {
  const io = state.io;
  try {
    if (!io || io.engine.clientsCount === 0) {
      state.paused = true;
      state.nextPollAtMs = Date.now() + IDLE_RECHECK_MS;
      schedule(IDLE_RECHECK_MS);
      return;
    }
    state.paused = false;

    await runCycle();

    state.nextPollAtMs = Date.now() + state.pollIntervalMs;
    schedule();
  } catch (err) {
    state.lastError = {
      statusCode: err.statusCode || null,
      message: err.message,
      at: new Date().toISOString(),
    };

    let backoffMs;
    if (err.statusCode === 429) {
      const retryAfter = Number(err.details && err.details.retryAfterSeconds);
      backoffMs = ((Number.isFinite(retryAfter) ? retryAfter : 0) + BACKOFF_429_MARGIN_SECONDS) * 1000;
    } else {
      backoffMs = Math.min(state.pollIntervalMs * 2, BACKOFF_ERROR_CAP_MS);
    }
    console.warn(`[poller] backing off ${(backoffMs / 1000).toFixed(0)}s after: ${err.message}`);
    state.nextPollAtMs = Date.now() + backoffMs;
    schedule(backoffMs);
  }
}

/**
 * On-demand bootstrap for a subscriber arriving before any snapshot exists.
 * Concurrent subscribers share one cycle (single priming promise); after it
 * completes, the caller emits the viewport-scoped snapshot.
 */
async function primeSnapshotFor(socket, bbox) {
  if (state.snapshotTime != null) return;
  if (!state.primePromise) {
    state.primePromise = runCycle().finally(() => {
      state.primePromise = null;
    });
  }
  await state.primePromise.catch(() => {});
  const snapshot = snapshotForBbox(bbox);
  if (snapshot) socket.emit('flights:snapshot', snapshot);
}

/**
 * Routes one diff to its rooms.
 * - flights:all receives the full delta (catch-all for world-zoom clients).
 * - each grid cell receives only the added/updated flights it contains, and
 *   only the removals of flights it last contained (cells computed from the
 *   previous snapshot, which is still state.snapshot at call time).
 */
function emitDelta(io, diff, time) {
  io.to(ALL_ROOM).emit('flights:update', {
    time,
    added: diff.added,
    updated: diff.updated,
    removed: diff.removed,
  });

  const roomDeltas = new Map();
  const roomFor = (cell) => {
    const room = cell || ALL_ROOM;
    if (!roomDeltas.has(room)) roomDeltas.set(room, { time, added: [], updated: [], removed: [] });
    return roomDeltas.get(room);
  };

  for (const flight of diff.added) {
    roomFor(cellForFlight(flight)).added.push(flight);
  }
  for (const flight of diff.updated) {
    roomFor(cellForFlight(flight)).updated.push(flight);
  }
  for (const id of diff.removed) {
    const cell = cellForFlight(state.snapshot.get(id));
    roomFor(cell).removed.push(id);
  }

  for (const [room, delta] of roomDeltas) {
    if (room === ALL_ROOM) continue; // already broadcast in full
    io.to(room).emit('flights:update', delta);
  }
}

/**
 * Viewport-scoped snapshot for a newly subscribed (or reconnecting) client.
 * The bbox shape matches socket payloads (south/west/north/east degrees).
 */
function snapshotForBbox(bbox) {
  if (state.snapshotTime == null) return null;
  const { south, west, north, east } = bbox;
  const flights = [];
  for (const flight of state.snapshot.values()) {
    const { latitude, longitude } = flight;
    if (latitude < south || latitude > north || longitude < west || longitude > east) continue;
    flights.push(flight);
    if (flights.length >= SNAPSHOT_CAP) break;
  }
  return { time: state.snapshotTime, count: flights.length, flights };
}

function start(io) {
  state.io = io;
  state.pollIntervalMs = computePollIntervalMs();
  console.log(
    `[poller] starting: interval ${state.pollIntervalMs}ms ` +
      `(${openskyService.isAuthenticated() ? 'authenticated' : 'anonymous'} budget)`
  );
  // Idle at boot until a client subscribes: with zero sockets there is no
  // audience, and anonymous credits are too scarce to spend on one.
  schedule(IDLE_RECHECK_MS);
}

function stop() {
  clearTimeout(state.timer);
  state.timer = null;
}

function getStatus() {
  return {
    running: state.timer !== null,
    paused: state.paused,
    connectedClients: state.io ? state.io.engine.clientsCount : 0,
    pollIntervalMs: state.pollIntervalMs,
    nextPollAtMs: state.nextPollAtMs,
    snapshotTime: state.snapshotTime,
    snapshotSize: state.snapshot.size,
    lastUpdateAtMs: state.lastUpdateAtMs,
    lastError: state.lastError,
  };
}

module.exports = {
  start,
  stop,
  getStatus,
  snapshotForBbox,
  primeSnapshotFor,
  _internals: { computePollIntervalMs, emitDelta },
};
