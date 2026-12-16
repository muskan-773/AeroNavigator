import { penaltyColor } from './WeatherOverlayLayer';

function row(label, value) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-[10px] uppercase tracking-wide text-slate-400">{label}</span>
      <span className="text-sm text-slate-100">{value}</span>
    </div>
  );
}

const fmt = (v, unit = '', digits = 0) =>
  Number.isFinite(v) ? `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ''}` : '—';

const windDirLabel = (deg) =>
  Number.isFinite(deg) ? `${deg.toFixed(0)}°` : '—';

/**
 * Weather panel for a clicked map point: conditions, visibility, and the
 * backend-derived penalty rendered as a colored severity bar.
 */
export default function WeatherPanel({ point, state, onClose }) {
  if (!point) return null;
  const { weather, penalty, loading, error } = state;
  const barColor = penaltyColor(penalty);

  return (
    <div className="absolute bottom-20 left-3 z-[1000] w-64 rounded-lg bg-slate-900/95 p-4 text-slate-100 shadow-lg ring-1 ring-slate-700 backdrop-blur">
      <div className="mb-2 flex items-start justify-between">
        <div>
          <div className="text-sm font-semibold text-sky-300">Weather at this point</div>
          <div className="text-[11px] text-slate-400">
            {point.lat.toFixed(3)}, {point.lon.toFixed(3)}
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded px-2 py-0.5 text-xs text-slate-400 ring-1 ring-slate-700 hover:text-slate-100"
          aria-label="Close weather panel"
        >
          ✕
        </button>
      </div>

      {loading && <div className="text-xs text-slate-400">Loading conditions…</div>}
      {error && <div className="text-xs text-rose-400">{error}</div>}

      {weather && (
        <>
          <div className="flex flex-col gap-1.5">
            {row('Temperature', fmt(weather.temperatureC, '°C', 1))}
            {row('Wind', `${fmt(weather.windSpeedKmh, 'km/h')} @ ${windDirLabel(weather.windDirectionDeg)}`)}
            {row('Gusts', fmt(weather.windGustKmh, 'km/h', 1))}
            {row('Precipitation', fmt(weather.precipitationMm, 'mm/h', 1))}
            {row('Visibility', weather.visibilityM != null ? `${(weather.visibilityM / 1000).toFixed(1)} km` : '—')}
            {row('Cloud cover', fmt(weather.cloudCoverPct, '%'))}
            {row('Weather code', fmt(weather.weatherCode))}
          </div>

          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wide text-slate-400">
              <span>Weather penalty</span>
              <span className="text-slate-200">{Number.isFinite(penalty) ? penalty.toFixed(2) : '—'}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded bg-slate-700">
              <div className="h-full rounded" style={{ width: `${Math.round((penalty ?? 0) * 100)}%`, backgroundColor: barColor }} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
