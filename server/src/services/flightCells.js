/**
 * Single source of truth for the grid-cell room scheme shared by the socket
 * layer (which joins rooms for a client's viewport) and the flight poller
 * (which routes each flight to its containing room).
 *
 * Cells are fixed 5-degree squares. A room named cell:<latIdx>:<lonIdx>
 * covers latitudes [latIdx*5, latIdx*5+5) and longitudes
 * [lonIdx*5, lonIdx*5+5), so any flight at (lat, lon) belongs to exactly one
 * cell: floor(lat/5), floor(lon/5).
 */
const CELL_SIZE_DEG = 5;
const ALL_ROOM = 'flights:all';

function cellForPosition(latitude, longitude) {
  return `cell:${Math.floor(latitude / CELL_SIZE_DEG)}:${Math.floor(longitude / CELL_SIZE_DEG)}`;
}

function cellForFlight(flight) {
  if (!flight) return null;
  const { latitude, longitude } = flight;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return cellForPosition(latitude, longitude);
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

/**
 * Groups flights (or any positioned objects) into cell -> flights[] so emitters
 * can build one payload per room instead of one emit per flight.
 */
function groupFlightsByCell(flights) {
  const groups = new Map();
  for (const flight of flights) {
    const cell = cellForFlight(flight);
    if (!cell) continue;
    if (!groups.has(cell)) groups.set(cell, []);
    groups.get(cell).push(flight);
  }
  return groups;
}

module.exports = { CELL_SIZE_DEG, ALL_ROOM, cellForPosition, cellForFlight, cellsForBbox, groupFlightsByCell };
