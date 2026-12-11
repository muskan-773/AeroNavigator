import FlightMap from './components/FlightMap';
import StatusPanel from './components/StatusPanel';

export default function App() {
  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <header className="absolute inset-x-0 top-0 z-[1000] flex items-center justify-between bg-slate-950/80 px-4 py-2 text-sm text-slate-100 ring-1 ring-slate-800 backdrop-blur">
        <h1 className="font-semibold">
          AeroNavigator <span className="text-sky-400">Live</span>
        </h1>
        <span className="hidden text-xs text-slate-400 sm:block">
          Phase 1 — scaffolding &amp; connectivity
        </span>
      </header>
      <FlightMap />
      <StatusPanel />
    </div>
  );
}
