import { useCallback, useEffect, useState } from 'react';
import {
  fetchSavedRoutes,
  deleteSavedRoute,
  fetchHistory,
  clearHistory,
} from '../api/persistence';

const when = (iso) => {
  const deltaMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(1, Math.round(deltaMs / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
};

const kmLabel = (route) => {
  const km = route?.result?.distanceKm;
  return Number.isFinite(km) ? `${km.toLocaleString()} km` : '—';
};

/**
 * Saved routes (load onto map / delete) plus recent searches (route plans and
 * flight searches recorded by the backend). Degrades gracefully: with no
 * backend persistence every call surfaces the 503 message inline.
 */
export default function SavedRoutesPanel({ onRouteLoaded, onClose }) {
  const [routes, setRoutes] = useState([]);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [routesRes, historyRes] = await Promise.all([
        fetchSavedRoutes(),
        fetchHistory(),
      ]);
      setRoutes(routesRes.savedRoutes || []);
      setHistory(historyRes.history || []);
    } catch (err) {
      setRoutes([]);
      setHistory([]);
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function handleLoad(route) {
    onRouteLoaded(route.result);
    setNotice(`Loaded ${route.origin}->${route.destination}`);
  }

  async function handleDelete(id) {
    try {
      await deleteSavedRoute(id);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleClearHistory() {
    try {
      await clearHistory();
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="absolute bottom-3 right-3 z-[1000] flex max-h-[70vh] w-72 flex-col gap-2 overflow-y-auto rounded-lg bg-slate-900/95 p-4 text-slate-100 shadow-lg ring-1 ring-slate-700 backdrop-blur">
      <div className="flex items-start justify-between">
        <div className="text-sm font-semibold text-sky-300">Saved routes &amp; history</div>
        <button
          onClick={onClose}
          className="rounded px-2 py-0.5 text-xs text-slate-400 ring-1 ring-slate-700 hover:text-slate-100"
          aria-label="Close saved routes panel"
        >
          ✕
        </button>
      </div>

      {error && <div className="text-xs text-rose-400">{error}</div>}
      {notice && <div className="text-xs text-emerald-400">{notice}</div>}

      <div className="text-[10px] uppercase tracking-wide text-slate-400">Saved routes</div>
      {routes.length === 0 && !error && (
        <div className="text-xs text-slate-500">No saved routes yet — plan one and hit “Save route”.</div>
      )}
      {routes.map((route) => (
        <div key={route._id} className="flex items-center justify-between gap-2 rounded bg-slate-800/70 px-2 py-1.5">
          <div className="min-w-0">
            <div className="truncate text-xs text-slate-100">{route.name}</div>
            <div className="text-[10px] text-slate-400">
              {route.origin}→{route.destination} · {kmLabel(route)} · {when(route.createdAt)}
            </div>
          </div>
          <div className="flex shrink-0 gap-1">
            <button
              onClick={() => handleLoad(route)}
              className="rounded bg-sky-500/80 px-2 py-0.5 text-[10px] font-semibold text-slate-950 hover:bg-sky-400"
            >
              Load
            </button>
            <button
              onClick={() => handleDelete(route._id)}
              className="rounded px-2 py-0.5 text-[10px] text-rose-300 ring-1 ring-rose-800 hover:text-rose-200"
            >
              Delete
            </button>
          </div>
        </div>
      ))}

      <div className="mt-1 flex items-center justify-between">
        <div className="text-[10px] uppercase tracking-wide text-slate-400">Recent searches</div>
        {history.length > 0 && (
          <button
            onClick={handleClearHistory}
            className="rounded px-2 py-0.5 text-[10px] text-slate-400 ring-1 ring-slate-700 hover:text-slate-100"
          >
            Clear
          </button>
        )}
      </div>
      {history.length === 0 && !error && (
        <div className="text-xs text-slate-500">Plans and flight searches will appear here.</div>
      )}
      {history.map((entry) => (
        <div key={entry._id} className="rounded bg-slate-800/50 px-2 py-1 text-[11px] text-slate-300">
          <span className={entry.type === 'route-plan' ? 'text-sky-300' : 'text-emerald-300'}>
            {entry.type === 'route-plan' ? 'route' : 'flights'}
          </span>{' '}
          {entry.query}
          <span className="text-slate-500"> · {when(entry.createdAt)}</span>
        </div>
      ))}
    </div>
  );
}
