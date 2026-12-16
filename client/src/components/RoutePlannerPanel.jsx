import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAirports, planRoute } from '../api/planner';
import { saveSavedRoute } from '../api/persistence';

const inputClass =
  'w-full rounded bg-slate-800/90 px-2 py-1 text-xs text-slate-100 ring-1 ring-slate-700 focus:outline-none focus:ring-sky-500';

function row(label, value) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[10px] uppercase tracking-wide text-slate-400">{label}</span>
      <span className="text-xs text-slate-100">{value}</span>
    </div>
  );
}

const fmtKm = (km) => (Number.isFinite(km) ? `${km.toLocaleString()} km` : '—');
const fmtH = (h) => (Number.isFinite(h) ? `${h.toFixed(1)} h` : '—');

/**
 * Route planner: airport pickers over the fetched static catalog, weather
 * weight slider, Plan button, loading/error states, and a result summary.
 * Successful plans are handed to the App via onRoutePlanned for map rendering.
 */
export default function RoutePlannerPanel({ onRoutePlanned, onClose }) {
  const [airports, setAirports] = useState([]);
  const [catalogError, setCatalogError] = useState(null);
  const [origin, setOrigin] = useState('LHR');
  const [destination, setDestination] = useState('JFK');
  const [weight, setWeight] = useState(1);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [saveState, setSaveState] = useState({ status: 'idle', message: '' });

  useEffect(() => {
    const controller = new AbortController();
    fetchAirports(controller.signal)
      .then((data) => setAirports(data.airports || []))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setCatalogError('Airport catalog unavailable');
      });
    return () => controller.abort();
  }, []);

  const options = useMemo(
    () =>
      airports
        .map((a) => (
          <option key={a.iata} value={a.iata}>
            {a.iata} · {a.city}, {a.country}
          </option>
        ))
        .sort((x, y) => x.key.localeCompare(y.key)),
    [airports]
  );

  async function handlePlan() {
    setPlanning(true);
    setError(null);
    try {
      const planned = await planRoute({
        origin,
        destination,
        weatherWeight: weight,
      });
      setResult(planned);
      onRoutePlanned(planned);
    } catch (err) {
      setResult(null);
      onRoutePlanned(null);
      setError(err.message || 'Route planning failed');
    } finally {
      setPlanning(false);
    }
  }

  async function handleSave() {
    if (!result) return;
    setSaveState({ status: 'saving', message: '' });
    try {
      await saveSavedRoute({
        name: `${origin}-${destination}${result.path.length > 2 ? ` via ${result.path.length - 2} stops` : ''}`,
        origin,
        destination,
        weatherWeight: weight,
        result,
      });
      setSaveState({ status: 'saved', message: 'Route saved' });
    } catch (err) {
      setSaveState({ status: 'error', message: err.message || 'Saving failed' });
    }
  }

  return (
    <div className="absolute top-14 right-3 z-[1000] w-72 rounded-lg bg-slate-900/95 p-4 text-slate-100 shadow-lg ring-1 ring-slate-700 backdrop-blur">
      <div className="mb-2 flex items-start justify-between">
        <div className="text-sm font-semibold text-sky-300">Route planner</div>
        <button
          onClick={onClose}
          className="rounded px-2 py-0.5 text-xs text-slate-400 ring-1 ring-slate-700 hover:text-slate-100"
          aria-label="Close route planner"
        >
          ✕
        </button>
      </div>

      {catalogError && <div className="text-xs text-rose-400">{catalogError}</div>}

      <div className="flex flex-col gap-2">
        <label className="text-[10px] uppercase tracking-wide text-slate-400">
          Origin
          <select className={inputClass} value={origin} onChange={(e) => setOrigin(e.target.value)}>
            {options}
          </select>
        </label>
        <label className="text-[10px] uppercase tracking-wide text-slate-400">
          Destination
          <select className={inputClass} value={destination} onChange={(e) => setDestination(e.target.value)}>
            {options}
          </select>
        </label>
        <label className="text-[10px] uppercase tracking-wide text-slate-400">
          Weather weight: {weight.toFixed(1)}
          <input
            type="range"
            min="0"
            max="3"
            step="0.1"
            value={weight}
            onChange={(e) => setWeight(Number(e.target.value))}
            className="mt-1 w-full accent-sky-400"
          />
        </label>
        <button
          onClick={handlePlan}
          disabled={planning || !origin || !destination || origin === destination}
          className="rounded bg-sky-500/90 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          {planning ? 'Planning…' : 'Plan route'}
        </button>
        <button
          onClick={handleSave}
          disabled={!result || saveState.status === 'saving'}
          className="rounded bg-emerald-500/80 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
        >
          {saveState.status === 'saving' ? 'Saving…' : 'Save route'}
        </button>
        {error && <div className="text-xs text-rose-400">{error}</div>}
        {saveState.status !== 'idle' && (
          <div className={saveState.status === 'error' ? 'text-xs text-rose-400' : 'text-xs text-emerald-400'}>
            {saveState.message}
          </div>
        )}
      </div>

      {result && (
        <div className="mt-3 border-t border-slate-700 pt-2">
          <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">
            Route: {result.path.join(' → ')}
          </div>
          <div className="flex flex-col gap-1">
            {row('Distance', fmtKm(result.distanceKm))}
            {row('Duration', fmtH(result.durationHours))}
            {row('Direct', fmtKm(result.directKm))}
            {row('Detour', fmtKm(result.detourKm))}
            {row('Weather cost', fmtKm(result.adjustedCostKm))}
            {row('Weather used', result.weatherUsed ? 'yes' : 'no — fallback to distance-only')}
          </div>
        </div>
      )}
    </div>
  );
}
