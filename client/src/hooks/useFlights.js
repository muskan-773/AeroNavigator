import { useEffect, useMemo, useRef, useState } from 'react';
import { socket } from '../sockets';

/**
 * Live flight feed.
 *
 * State model: a plain object keyed by icao24 holding the newest known
 * record per aircraft. The server sends:
 * - flights:snapshot { time, flights[] } — viewport-scoped bootstrap, replaces
 *   the whole store (safe on reconnect or large viewport change).
 * - flights:update { time, added[], updated[], removed[] } — deltas applied
 *   in place; `updated` records replace their previous entry wholesale.
 */
export function useFlights() {
  const [flightsByKey, setFlightsByKey] = useState({});
  const [receivedAt, setReceivedAt] = useState(null);

  useEffect(() => {
    const onSnapshot = ({ flights }) => {
      const next = {};
      for (const flight of flights || []) {
        if (flight?.icao24) next[flight.icao24] = flight;
      }
      setFlightsByKey(next);
      setReceivedAt(Date.now());
    };

    const onUpdate = ({ added = [], updated = [], removed = [] }) => {
      setFlightsByKey((prev) => {
        const next = { ...prev };
        for (const flight of [...added, ...updated]) {
          if (flight?.icao24) next[flight.icao24] = flight;
        }
        for (const id of removed) delete next[id];
        return next;
      });
      setReceivedAt(Date.now());
    };

    socket.on('flights:snapshot', onSnapshot);
    socket.on('flights:update', onUpdate);
    return () => {
      socket.off('flights:snapshot', onSnapshot);
      socket.off('flights:update', onUpdate);
    };
  }, []);

  const flights = useMemo(() => Object.values(flightsByKey), [flightsByKey]);
  return { flights, flightsByKey, receivedAt };
}

/**
 * Dead-reckoning positions: between server updates (which arrive on the
 * quota-driven cadence, not continuously) each marker is extrapolated along
 * its reported heading and ground speed, capped so stale records stop moving.
 *
 * Positions recompute on a 1s tick and Leaflet's marker transform is given a
 * matching CSS transition, so aircraft glide between updates instead of
 * teleporting.
 */
const METERS_PER_DEG_LAT = 111_320;
const MAX_EXTRAPOLATION_SECONDS = 120;

export function useExtrapolatedPositions(flights, receivedAt, tickMs = 1000) {
  const [positions, setPositions] = useState({});
  const latest = useRef({ flights, receivedAt });
  latest.current = { flights, receivedAt };

  useEffect(() => {
    const compute = () => {
      const { flights: current, receivedAt: stamp } = latest.current;
      if (!stamp) return;
      const elapsed = Math.min((Date.now() - stamp) / 1000, MAX_EXTRAPOLATION_SECONDS);
      const next = {};
      for (const flight of current) {
        const { latitude, longitude, velocityMs, trueTrackDeg } = flight;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
        if (!Number.isFinite(velocityMs) || !Number.isFinite(trueTrackDeg) || elapsed <= 0) {
          next[flight.icao24] = { lat: latitude, lon: longitude };
          continue;
        }
        const distance = velocityMs * elapsed;
        const rad = (trueTrackDeg * Math.PI) / 180;
        const latRad = (latitude * Math.PI) / 180;
        const cosLat = Math.abs(Math.cos(latRad)) < 1e-6 ? 1e-6 : Math.abs(Math.cos(latRad));
        next[flight.icao24] = {
          lat: latitude + (distance * Math.cos(rad)) / METERS_PER_DEG_LAT,
          lon: longitude + (distance * Math.sin(rad)) / (METERS_PER_DEG_LAT * cosLat),
        };
      }
      setPositions(next);
    };

    compute();
    const timer = setInterval(compute, tickMs);
    return () => clearInterval(timer);
  }, [tickMs]);

  return positions;
}
