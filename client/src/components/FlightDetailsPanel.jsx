import { penaltyColor } from './WeatherOverlayLayer';

const M_TO_FT = 3.28084;
const MS_TO_KMH = 3.6;
const MS_TO_KT = 1.94384;

function row(label, value) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-[10px] uppercase tracking-wide text-slate-400">{label}</span>
      <span className="text-sm text-slate-100">{value}</span>
    </div>
  );
}

const fmt = (v, digits = 0) => (Number.isFinite(v) ? v.toFixed(digits) : '—');

/**
 * Side panel with the details for the selected flight, including live weather
 * at the aircraft's current position (fetched by the App via usePointWeather
 * and passed in with its penalty).
 */
export default function FlightDetailsPanel({ flight, weather, penalty, weatherLoading, weatherError, onClose }) {
  if (!flight) return null;

  const altitudeM = flight.geoAltitudeM ?? flight.baroAltitudeM;

  return (
    <div className="absolute top-14 left-3 z-[1000] w-64 rounded-lg bg-slate-900/95 p-4 text-slate-100 shadow-lg ring-1 ring-slate-700 backdrop-blur">
      <div className="mb-2 flex items-start justify-between">
        <div>
          <div className="text-lg font-semibold text-sky-300">{flight.callsign || flight.icao24}</div>
          <div className="text-[11px] text-slate-400">{flight.icao24} · {flight.originCountry || 'unknown'}</div>
        </div>
        <button
          onClick={onClose}
          className="rounded px-2 py-0.5 text-xs text-slate-400 ring-1 ring-slate-700 hover:text-slate-100"
          aria-label="Close flight details"
        >
          ✕
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {row('Altitude', `${fmt(altitudeM)} m · ${fmt(altitudeM != null ? altitudeM * M_TO_FT : null)} ft`)}
        {row('Ground speed', `${fmt(flight.velocityMs)} m/s · ${fmt(flight.velocityMs != null ? flight.velocityMs * MS_TO_KMH : null)} km/h · ${fmt(flight.velocityMs != null ? flight.velocityMs * MS_TO_KT : null)} kt`)}
        {row('Heading', flight.trueTrackDeg != null ? `${fmt(flight.velocityMs != null ? flight.trueTrackDeg : null, 1)}°` : '—')}
        {row('Vertical rate', flight.verticalRateMs != null ? `${fmt(flight.verticalRateMs, 1)} m/s` : '—')}
        {row('Status', flight.onGround ? 'On ground' : 'Airborne')}
        {row('Squawk', flight.squawk || '—')}
        {row('Position', `${fmt(flight.latitude, 3)}, ${fmt(flight.longitude, 3)}`)}
      </div>

      <div className="mt-3 border-t border-slate-700 pt-2">
        <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">Weather at aircraft</div>
        {weatherLoading && <div className="text-xs text-slate-400">Loading conditions…</div>}
        {weatherError && <div className="text-xs text-rose-400">{weatherError}</div>}
        {weather && (
          <>
            <div className="flex flex-col gap-1">
              {row('Temperature', fmt(weather.temperatureC, '°C', 1))}
              {row('Wind', `${fmt(weather.windSpeedKmh, 'km/h')} @ ${Number.isFinite(weather.windDirectionDeg) ? `${weather.windDirectionDeg.toFixed(0)}°` : '—'}`)}
              {row('Gusts', fmt(weather.windGustKmh, 'km/h', 1))}
              {row('Precipitation', fmt(weather.precipitationMm, 'mm/h', 1))}
              {row('Visibility', weather.visibilityM != null ? `${(weather.visibilityM / 1000).toFixed(1)} km` : '—')}
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] uppercase tracking-wide text-slate-400">
              <span>Weather penalty</span>
              <span style={{ color: penaltyColor(penalty) }}>
                {Number.isFinite(penalty) ? penalty.toFixed(2) : '—'}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
