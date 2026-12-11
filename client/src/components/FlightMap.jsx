import { MapContainer, TileLayer, useMapEvents } from 'react-leaflet';
import { useEffect, useRef } from 'react';
import { socket } from '../sockets';

/**
 * Subscribes the map viewport to the backend so Phase 3 can scope flight
 * emissions to this client's bounding box (grid-cell rooms).
 */
function ViewportReporter() {
  const lastKey = useRef('');

  useMapEvents({
    moveend: (event) => report(event.target),
    zoomend: (event) => report(event.target),
  });

  function report(map) {
    const b = map.getBounds();
    const bbox = {
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    };
    const key = [bbox.south, bbox.west, bbox.north, bbox.east]
      .map((n) => n.toFixed(1))
      .join(',');
    if (key === lastKey.current) return;
    lastKey.current = key;
    socket.emit('viewport:subscribe', bbox, (ack) => {
      if (!ack?.ok) console.warn('viewport:subscribe rejected', ack);
    });
  }

  return null;
}

export default function FlightMap() {
  return (
    <MapContainer
      center={[20, 10]}
      zoom={3}
      minZoom={2}
      scrollWheelZoom
      worldCopyJump
      className="h-full w-full"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {/* Flight markers arrive in Phase 3. */}
      <ViewportReporter />
    </MapContainer>
  );
}
