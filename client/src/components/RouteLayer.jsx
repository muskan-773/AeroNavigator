import { CircleMarker, Polyline, Tooltip } from 'react-leaflet';

/**
 * Planned-route rendering: solid polyline through the ordered waypoints,
 * dashed great-circle line for the origin→destination comparison, and circle
 * markers with IATA tooltips. Rendered above the weather overlay and below
 * the live flight markers.
 */
export default function RouteLayer({ route }) {
  if (!route || !route.waypoints?.length) return null;

  const plannedPositions = route.waypoints.map((w) => [w.latitude, w.longitude]);
  const origin = route.waypoints[0];
  const destination = route.waypoints[route.waypoints.length - 1];
  const directPositions = [
    [origin.latitude, origin.longitude],
    [destination.latitude, destination.longitude],
  ];

  return (
    <>
      <Polyline
        positions={directPositions}
        pathOptions={{ color: '#94a3b8', weight: 2, dashArray: '6 8', opacity: 0.8 }}
      />
      <Polyline
        positions={plannedPositions}
        pathOptions={{ color: '#38bdf8', weight: 4, opacity: 0.9 }}
      />
      {route.waypoints.map((waypoint, index) => (
        <CircleMarker
          key={waypoint.iata}
          center={[waypoint.latitude, waypoint.longitude]}
          radius={index === 0 || index === route.waypoints.length - 1 ? 7 : 5}
          pathOptions={{
            color: '#0c4a6e',
            fillColor: index === 0 || index === route.waypoints.length - 1 ? '#38bdf8' : '#a5f3fc',
            fillOpacity: 0.95,
            weight: 2,
          }}
        >
          <Tooltip direction="top" offset={[0, -6]} opacity={1}>
            {waypoint.iata} · {waypoint.city}
            {waypoint.penalty ? ` · penalty ${waypoint.penalty.toFixed(2)}` : ''}
          </Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}
