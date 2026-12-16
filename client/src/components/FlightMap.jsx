import { MapContainer, TileLayer, useMapEvents } from 'react-leaflet';
import FlightLayer from './FlightLayer';
import WeatherOverlayLayer from './WeatherOverlayLayer';
import RouteLayer from './RouteLayer';
import { subscribeViewport } from '../sockets';

/**
 * Reports the map viewport to the backend whenever it settles, so the server
 * scopes flight emissions to the grid-cell rooms covering this box, and to
 * the App so the weather overlay can fetch a grid for the same area.
 */
function ViewportReporter({ onViewportChange }) {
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
    // World copies wrap longitude past ±180; clamp so server validation holds.
    bbox.west = Math.max(-180, Math.min(180, bbox.west));
    bbox.east = Math.max(-180, Math.min(180, bbox.east));
    if (bbox.west >= bbox.east) bbox.east = 179.999;

    subscribeViewport(bbox);
    if (onViewportChange) onViewportChange({ bbox, zoom: map.getZoom() });
  }

  return null;
}

function ClickReporter({ onMapClick }) {
  useMapEvents({
    click: (event) => onMapClick(event.latlng),
  });
  return null;
}

export default function FlightMap({
  flights, positions, selectedId, onSelect,
  weatherPoints, overlayEnabled, route, onMapClick, onViewportChange,
}) {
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
      <ViewportReporter onViewportChange={onViewportChange} />
      <ClickReporter onMapClick={onMapClick} />
      {overlayEnabled && <WeatherOverlayLayer points={weatherPoints} />}
      <RouteLayer route={route} />
      <FlightLayer flights={flights} positions={positions} selectedId={selectedId} onSelect={onSelect} />
    </MapContainer>
  );
}
