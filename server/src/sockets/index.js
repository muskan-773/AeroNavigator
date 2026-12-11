/**
 * Socket.IO bootstrap.
 *
 * Viewport rooms strategy: a client emits `viewport:subscribe` with its map
 * bounding box. We do NOT create one room per exact viewport (every client
 * would get a private room, defeating fan-out). Instead we quantize the box
 * to fixed 5-degree grid cells and join one room per covered cell, e.g.
 * `cell:8:37`. When the flight poller (Phase 3) emits updates, it computes
 * each flight's containing cell and targets those rooms only.
 */

const CELL_SIZE_DEG = 5;
/**
 * Safety valve: a world-zoom viewport covers ~2600 cells. Joining that many
 * rooms per socket is wasteful, so past the cap the client falls back to a
 * single catch-all room and the emit step (Phase 3) sends unscoped updates
 * to that room. Trade-off: slight over-delivery at world zoom, bounded work.
 */
const MAX_ROOMS_PER_SOCKET = 512;
const ALL_ROOM = 'flights:all';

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

function cellsForBbox({ south, west, north, east }) {
  const cells = new Set();
  const latStart = Math.floor(south / CELL_SIZE_DEG) * CELL_SIZE_DEG;
  const lonStart = Math.floor(west / CELL_SIZE_DEG) * CELL_SIZE_DEG;
  for (let lat = latStart; lat <= north; lat += CELL_SIZE_DEG) {
    for (let lon = lonStart; lon <= east; lon += CELL_SIZE_DEG) {
      cells.add(`cell:${Math.floor(lat / CELL_SIZE_DEG)}:${Math.floor(lon / CELL_SIZE_DEG)}`);
    }
  }
  return [...cells];
}

function initSocket(io) {
  io.on('connection', (socket) => {
    console.log(`[socket] connected: ${socket.id}`);
    socket.data.rooms = new Set();

    socket.on('viewport:subscribe', (bbox, ack) => {
      const valid = validateBbox(bbox);
      if (!valid) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid bounding box' });
        return;
      }
      // Leave previously joined viewport rooms, then join the new set.
      for (const room of socket.data.rooms) socket.leave(room);
      socket.data.rooms.clear();

      const cells = cellsForBbox(valid);
      const rooms = cells.length > MAX_ROOMS_PER_SOCKET ? [ALL_ROOM] : cells;
      for (const room of rooms) {
        socket.join(room);
        socket.data.rooms.add(room);
      }
      if (typeof ack === 'function') ack({ ok: true, rooms });
    });

    socket.on('viewport:unsubscribe', () => {
      for (const room of socket.data.rooms) socket.leave(room);
      socket.data.rooms.clear();
    });

    socket.on('disconnect', () => {
      console.log(`[socket] disconnected: ${socket.id}`);
    });
  });
}

module.exports = { initSocket, cellsForBbox, CELL_SIZE_DEG };
