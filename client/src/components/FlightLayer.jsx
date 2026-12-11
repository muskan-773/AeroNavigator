import { useEffect, useMemo, useState } from 'react';
import { Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

/**
 * Marker layer for live flights.
 *
 * Performance strategy: the DOM cost scales with marker count, not flight
 * count, so rendering is capped by zoom level (world view shows a sample,
 * regional zoom shows everything the viewport subscription delivered).
 * Icons are cached per rounded heading bucket (5° steps) — a full icon
 * rebuild per flight per tick would churn Leaflet DOM wrappers.
 */

const PLANE_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 1.5 L13.6 8.6 L22 12 L13.6 15.4 L12 22.5 L10.4 15.4 L2 12 L10.4 8.6 Z"
        fill="#38bdf8" fill-opacity="0.92" stroke="#0c4a6e" stroke-width="0.7"/>
</svg>`;

const iconCache = new Map();

function planeIcon(trueTrackDeg) {
  const bucket = Math.round((Number.isFinite(trueTrackDeg) ? trueTrackDeg : 0) / 5) * 5;
  if (iconCache.has(bucket)) return iconCache.get(bucket);
  const icon = L.divIcon({
    className: 'plane-marker-wrapper',
    html: `<div class="plane-marker" style="transform: rotate(${bucket}deg)">${PLANE_SVG}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
  iconCache.set(bucket, icon);
  return icon;
}

function capForZoom(zoom) {
  if (zoom >= 7) return 600;
  if (zoom >= 5) return 300;
  if (zoom >= 4) return 150;
  return 80;
}

export default function FlightLayer({ flights, positions, selectedId, onSelect }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());

  useMapEvents({
    zoomend: (event) => setZoom(event.target.getZoom()),
  });

  useEffect(() => {
    setZoom(map.getZoom());
  }, [map]);

  const cap = capForZoom(zoom);

  const rendered = useMemo(() => {
    const capWeight = (f) => (f.onGround ? 1 : 0); // prefer airborne when sampling down
    const sorted = [...flights].sort((a, b) => capWeight(a) - capWeight(b));
    return sorted.slice(0, cap);
  }, [flights, cap]);

  return rendered.map((flight) => {
    const pos = positions[flight.icao24] || { lat: flight.latitude, lon: flight.longitude };
    return (
      <Marker
        key={flight.icao24}
        position={[pos.lat, pos.lon]}
        icon={planeIcon(flight.trueTrackDeg)}
        zIndexOffset={flight.icao24 === selectedId ? 1000 : 0}
        eventHandlers={{ click: () => onSelect(flight.icao24) }}
      />
    );
  });
}
