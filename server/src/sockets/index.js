const poller = require('../services/flightPoller.service');
const { cellsForBbox, ALL_ROOM } = require('../services/flightCells');

/**
 * Socket.IO layer.
 *
 * Client contract:
 * - client emits `viewport:subscribe` { south, west, north, east } whenever
 *   its map viewport settles; the server joins the grid-cell rooms covering
 *   that box (quantized to 5° cells) and immediately pushes a viewport-scoped
 *   `flights:snapshot`. Deltas arrive afterwards as `flights:update` events
 *   scoped to those same rooms.
 * - a world-zoom viewport exceeds the room cap and joins `flights:all`
 *   instead, receiving unscoped deltas.
 * - `viewport:unsubscribe` leaves all rooms (e.g. before a route-planner page).
 *
 * Room count cap rationale: exact viewports never collide, so per-bbox rooms
 * would defeat fan-out entirely; quantized cells are shared across clients,
 * and the cap bounds per-socket room membership at sane levels.
 */
const MAX_ROOMS_PER_SOCKET = 512;
const SUBSCRIBE_THROTTLE_MS = 750;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateBbox(bbox) {
  if (!bbox || typeof bbox !== 'object') return null;
  const { south, west, north, east } = bbox;
  if (![south, west, north, east].every(isFiniteNumber)) return null;
  if (south >= north || west >= east) return null;
  if (south < -90 || north > 90 || west < -180 || east > 180) return null;
  return { south, west, north, east };
}

function subscribeSocket(socket, bbox) {
  for (const room of socket.data.rooms) socket.leave(room);
  socket.data.rooms.clear();

  const cells = cellsForBbox(bbox);
  const rooms = cells.length > MAX_ROOMS_PER_SOCKET ? [ALL_ROOM] : cells;
  for (const room of rooms) {
    socket.join(room);
    socket.data.rooms.add(room);
  }
  socket.data.bbox = bbox;

  // Full state first, deltas afterwards — mirrors the cache-aside pattern:
  // cold clients bootstrap from the snapshot instead of waiting one cadence.
  const snapshot = poller.snapshotForBbox(bbox);
  if (snapshot) {
    socket.emit('flights:snapshot', snapshot);
  } else {
    // Fresh boot / idle loop: prime one cycle on demand, then push.
    poller.primeSnapshotFor(socket, bbox);
  }

  return rooms;
}

function initSocket(io) {
  io.on('connection', (socket) => {
    console.log(`[socket] connected: ${socket.id}`);
    socket.data.rooms = new Set();
    socket.data.bbox = null;
    socket.data.lastSubscribeAt = 0;

    socket.on('viewport:subscribe', (bbox, ack) => {
      const now = Date.now();
      if (now - socket.data.lastSubscribeAt < SUBSCRIBE_THROTTLE_MS) {
        if (typeof ack === 'function') ack({ ok: true, throttled: true, rooms: [...socket.data.rooms] });
        return;
      }
      socket.data.lastSubscribeAt = now;

      const valid = validateBbox(bbox);
      if (!valid) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid bounding box' });
        return;
      }
      const rooms = subscribeSocket(socket, valid);
      if (typeof ack === 'function') ack({ ok: true, rooms });
    });

    socket.on('viewport:unsubscribe', () => {
      for (const room of socket.data.rooms) socket.leave(room);
      socket.data.rooms.clear();
      socket.data.bbox = null;
    });

    // Socket.IO reconnects get a fresh session id and no room membership, so
    // replaying the last known viewport re-primes rooms + snapshot.
    socket.on('disconnect', () => {
      console.log(`[socket] disconnected: ${socket.id}`);
      socket.data.rooms.clear();
      socket.data.bbox = null;
    });
  });
}

module.exports = { initSocket };
