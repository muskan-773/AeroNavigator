import { useEffect, useMemo, useRef, useState } from 'react';
import FlightMap from './components/FlightMap';
import StatusPanel from './components/StatusPanel';
import SearchBar from './components/SearchBar';
import FlightDetailsPanel from './components/FlightDetailsPanel';
import WeatherPanel from './components/WeatherPanel';
import RoutePlannerPanel from './components/RoutePlannerPanel';
import SavedRoutesPanel from './components/SavedRoutesPanel';
import { recordHistory } from './api/persistence';
import { useFlights, useExtrapolatedPositions } from './hooks/useFlights';
import { usePointWeather } from './hooks/usePointWeather';
import { useWeatherGrid } from './hooks/useWeatherGrid';

const EMPTY_FILTERS = { callsign: '', country: '', altMin: '', altMax: '' };

function altitudeOf(flight) {
  return flight.geoAltitudeM ?? flight.baroAltitudeM ?? null;
}

export default function App() {
  const { flights, flightsByKey, receivedAt } = useFlights();
  const positions = useExtrapolatedPositions(flights, receivedAt);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState(null);
  const [clickedPoint, setClickedPoint] = useState(null);
  const [overlayEnabled, setOverlayEnabled] = useState(false);
  const [viewport, setViewport] = useState(null);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [routeResult, setRouteResult] = useState(null);
  const [savedPanelOpen, setSavedPanelOpen] = useState(false);

  const selectedFlight = selectedId ? flightsByKey[selectedId] || null : null;

  // Record flight searches (non-empty filter sets) into history, debounced so
  // typing in the search bar does not spam the ledger. Failures (including the
  // no-persistence 503) are silently ignored — filtering must never break.
  const recordedKey = useRef('');
  useEffect(() => {
    const active = Object.values(filters).some((value) => String(value).trim() !== '');
    const key = JSON.stringify(filters);
    if (!active || key === recordedKey.current) return;
    recordedKey.current = key;
    const timer = setTimeout(() => {
      recordHistory('flight-search', `filters ${key.slice(0, 280)}`).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [filters]);

  const pointWeather = usePointWeather(clickedPoint?.lat ?? null, clickedPoint?.lon ?? null);
  const flightWeather = usePointWeather(
    selectedFlight?.latitude ?? null,
    selectedFlight?.longitude ?? null
  );
  const grid = useWeatherGrid({ enabled: overlayEnabled, viewport });

  const filtered = useMemo(() => {
    const callsign = filters.callsign.trim().toUpperCase();
    const country = filters.country.trim().toLowerCase();
    const altMin = filters.altMin === '' ? null : Number(filters.altMin);
    const altMax = filters.altMax === '' ? null : Number(filters.altMax);

    return flights.filter((f) => {
      if (callsign && !(f.callsign || '').toUpperCase().includes(callsign)) return false;
      if (country && !(f.originCountry || '').toLowerCase().includes(country)) return false;
      const alt = altitudeOf(f);
      if (altMin !== null && (alt === null || alt < altMin)) return false;
      if (altMax !== null && (alt === null || alt > altMax)) return false;
      return true;
    });
  }, [flights, filters]);

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <header className="absolute inset-x-0 top-0 z-[1000] flex items-center justify-between bg-slate-950/80 px-4 py-2 text-sm text-slate-100 ring-1 ring-slate-800 backdrop-blur">
        <h1 className="font-semibold">
          AeroNavigator <span className="text-sky-400">Live</span>
        </h1>
        <div className="flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={overlayEnabled}
              onChange={(event) => setOverlayEnabled(event.target.checked)}
              className="h-3.5 w-3.5 accent-sky-400"
            />
            Weather overlay
          </label>
          <button
            onClick={() => setPlannerOpen((open) => !open)}
            className="rounded px-2 py-1 text-xs text-slate-300 ring-1 ring-slate-700 hover:text-slate-100"
          >
            {plannerOpen ? 'Hide planner' : 'Route planner'}
          </button>
          <button
            onClick={() => setSavedPanelOpen((open) => !open)}
            className="rounded px-2 py-1 text-xs text-slate-300 ring-1 ring-slate-700 hover:text-slate-100"
          >
            {savedPanelOpen ? 'Hide saved' : 'Saved'}
          </button>
          {overlayEnabled && (
            <span className="hidden text-[11px] text-slate-400 sm:block">
              {grid.loading && 'loading grid…'}
              {grid.error && <span className="text-rose-400">{grid.error}</span>}
              {!grid.loading && !grid.error && (grid.disabledBelowZoom
                ? 'zoom in to load the grid'
                : `${grid.points.length} cells`)}
            </span>
          )}
          <span className="hidden text-xs text-slate-400 md:block">Phase 6 — saved routes &amp; history</span>
        </div>
      </header>

      <FlightMap
        flights={filtered}
        positions={positions}
        selectedId={selectedId}
        onSelect={setSelectedId}
        weatherPoints={grid.points}
        overlayEnabled={overlayEnabled}
        route={routeResult}
        onMapClick={({ lat, lng }) => setClickedPoint({ lat, lon: lng })}
        onViewportChange={setViewport}
      />

      <StatusPanel />
      <SearchBar filters={filters} onChange={setFilters} total={flights.length} visible={filtered.length} />
      <FlightDetailsPanel
        flight={selectedFlight}
        weather={flightWeather.weather}
        penalty={flightWeather.penalty}
        weatherLoading={flightWeather.loading}
        weatherError={flightWeather.error}
        onClose={() => setSelectedId(null)}
      />
      <WeatherPanel point={clickedPoint} state={pointWeather} onClose={() => setClickedPoint(null)} />
      {plannerOpen && (
        <RoutePlannerPanel
          onRoutePlanned={setRouteResult}
          onClose={() => {
            setPlannerOpen(false);
            setRouteResult(null);
          }}
        />
      )}
      {savedPanelOpen && (
        <SavedRoutesPanel onRouteLoaded={setRouteResult} onClose={() => setSavedPanelOpen(false)} />
      )}
    </div>
  );
}
