import { useServerStatus } from '../hooks/useServerStatus';

const dot = (state) => {
  if (state.startsWith('up') || state.startsWith('connected')) return 'bg-emerald-400';
  if (state === 'checking' || state === 'connecting') return 'bg-amber-400 animate-pulse';
  return 'bg-rose-500';
};

export default function StatusPanel() {
  const { rest, socket } = useServerStatus();

  return (
    <div className="absolute top-3 right-3 z-[1000] rounded-lg bg-slate-900/90 p-3 text-xs text-slate-200 shadow-lg ring-1 ring-slate-700 backdrop-blur">
      <div className="mb-1 font-semibold uppercase tracking-wide text-slate-400">System status</div>
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${dot(rest)}`} />
        <span>REST API: {rest}</span>
      </div>
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${dot(socket)}`} />
        <span>Socket.IO: {socket}</span>
      </div>
    </div>
  );
}
