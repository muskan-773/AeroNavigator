import { LayerGroup, Marker } from 'react-leaflet';
import L from 'leaflet';

/**
 * Toggleable weather overlay: one arrow per grid cell rotated into the wind's
 * direction, colored by the backend-computed weatherPenalty bucket, plus a
 * droplet badge when precipitation is falling. ≤100 markers, so no clustering
 * is needed.
 */

const COLORS = ['#34d399', '#fbbf24', '#fb923c', '#ef4444'];

export function penaltyColor(penalty) {
  if (penalty == null) return COLORS[0];
  if (penalty < 0.25) return COLORS[0];
  if (penalty < 0.5) return COLORS[1];
  if (penalty < 0.75) return COLORS[2];
  return COLORS[3];
}

const ARROW_SVG = (color) => `<svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg">
  <path d="M22 4 L12 21 L9.5 13.5 L2 11 Z" fill="${color}" fill-opacity="0.85" stroke="#0f172a" stroke-width="0.8"/>
</svg>`;

const iconCache = new Map();

function arrowIcon(windDirectionDeg, penalty, precipitationMm) {
  const dirBucket = Math.round((Number.isFinite(windDirectionDeg) ? windDirectionDeg : 0) / 5) * 5;
  const color = penaltyColor(penalty);
  const precip = Number.isFinite(precipitationMm) && precipitationMm > 0;
  const heavy = Number.isFinite(precipitationMm) && precipitationMm >= 4;
  const cacheKey = `${dirBucket}|${color}|${precip ? (heavy ? 2 : 1) : 0}`;
  if (iconCache.has(cacheKey)) return iconCache.get(cacheKey);

  const icon = L.divIcon({
    className: 'wind-arrow-wrapper',
    html:
      `<div class="wind-arrow" style="transform: rotate(${dirBucket}deg)">${ARROW_SVG(color)}</div>` +
      (precip ? `<div class="precip-badge${heavy ? ' precip-heavy' : ''}">💧</div>` : ''),
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
  iconCache.set(cacheKey, icon);
  return icon;
}

export default function WeatherOverlayLayer({ points }) {
  return (
    <LayerGroup>
      {(points || []).map((point) => {
        const w = point.weather || {};
        return (
          <Marker
            key={`wx-${point.latitude},${point.longitude}`}
            position={[point.latitude, point.longitude]}
            interactive={false}
            icon={arrowIcon(w.windDirectionDeg, point.penalty, w.precipitationMm)}
          />
        );
      })}
    </LayerGroup>
  );
}
