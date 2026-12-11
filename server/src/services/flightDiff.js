/**
 * Pure snapshot diffing for the live flight pipeline.
 *
 * The poller keeps a Map keyed by icao24 of the last emitted snapshot. Each
 * poll produces the next normalized snapshot; this module compares the two and
 * returns only what changed, so sockets receive small deltas instead of a
 * multi-megabyte world snapshot every cycle.
 */
const TRACKED_FIELDS = [
  'callsign',
  'originCountry',
  'longitude',
  'latitude',
  'baroAltitudeM',
  'onGround',
  'velocityMs',
  'trueTrackDeg',
  'verticalRateMs',
  'geoAltitudeM',
  'squawk',
  'lastContact',
];

function hasChanged(prev, next) {
  for (const field of TRACKED_FIELDS) {
    if (prev[field] !== next[field]) return true;
  }
  return false;
}

/**
 * @param {Map<string, object>} prevMap icao24 -> previously emitted flight.
 * @param {object[]} nextFlights normalized flights from the newest poll.
 * @returns {{ added: object[], updated: object[], removed: string[] }}
 *   removed carries icao24 ids only — the poller still holds the previous
 *   record, so it can route the removal to the correct cell room.
 */
function computeFlightDiff(prevMap, nextFlights) {
  const added = [];
  const updated = [];

  for (const flight of nextFlights) {
    if (!flight || !flight.icao24) continue;
    const prev = prevMap.get(flight.icao24);
    if (!prev) {
      added.push(flight);
    } else if (hasChanged(prev, flight)) {
      updated.push(flight);
    }
  }

  const removed = [];
  const nextIds = new Set(nextFlights.map((f) => f && f.icao24).filter(Boolean));
  for (const id of prevMap.keys()) {
    if (!nextIds.has(id)) removed.push(id);
  }

  return { added, updated, removed };
}

module.exports = { computeFlightDiff, TRACKED_FIELDS };
