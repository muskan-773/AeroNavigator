import { MapContainer, TileLayer, useMapEvents } from 'react-leaflet';
import FlightLayer from './FlightLayer';
import { subscribeViewport } from '../sockets';

/**
 * Reports the map viewport to the backend whenever it settles, so the server
 * scopes flight emissions to the grid-cell rooms covering this box.
 */
function ViewportReporter() {
  useMapEvents({
    moveend: (event) => report(event.target),
    zoomend: (event) => report(event.target),
  });
  return null;
}

let lastKey = '';
function report(map) {
  const b = map.getBounds();
  const bbox = {
    south: b.getSouth(),
    west: b.getWest(),
    north: b.getNorth(),
    east: b.getEast(),
  };
  // World copies wrap longitude past ±180; clamp so server validation holds.
  bbox.west = Math.max(-180, Math.min(180, bbox.west));
  bbox.east = Math.max(-180, Math.min(180, bbox.east));
  if (bbox.west >= bbox.east) bbox.east = 179.999;

  const key = [bbox.south, bbox.west, bbox.north, bbox.east].map((n) => n.toFixed(1)).join(',');
  if (key === lastKey) return;
  lastKey = key;
  subscribeViewport(bbox);
}

export default function FlightMap({ flights, positions, selectedId, onSelect }) {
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
      <ViewportReporter />
      <FlightLayer flights={flights} positions={positions} selectedId={selectedId} onSelect={onSelect} />
    </MapContainer>
  );
}
