/**
 * Flight search/filter bar: callsign substring, origin country substring,
 * altitude range in meters. Filtering itself lives in App.jsx so both the
 * marker layer and the result count share one memoized computation.
 */
const inputClass =
  'w-28 rounded bg-slate-800/90 px-2 py-1 text-xs text-slate-100 ring-1 ring-slate-700 placeholder:text-slate-500 focus:outline-none focus:ring-sky-500';

const labelClass = 'flex flex-col gap-1 text-[10px] uppercase tracking-wide text-slate-400';

export default function SearchBar({ filters, onChange, total, visible }) {
  const set = (field) => (event) => onChange({ ...filters, [field]: event.target.value });

  return (
    <div className="absolute inset-x-0 bottom-3 z-[1000] mx-auto flex w-fit max-w-[95vw] flex-wrap items-end gap-3 rounded-lg bg-slate-900/90 p-3 shadow-lg ring-1 ring-slate-700 backdrop-blur">
      <label className={labelClass}>
        Callsign
        <input className={inputClass} placeholder="BAW" value={filters.callsign} onChange={set('callsign')} />
      </label>
      <label className={labelClass}>
        Country
        <input className={inputClass} placeholder="France" value={filters.country} onChange={set('country')} />
      </label>
      <label className={labelClass}>
        Alt min (m)
        <input className={inputClass} type="number" placeholder="0" value={filters.altMin} onChange={set('altMin')} />
      </label>
      <label className={labelClass}>
        Alt max (m)
        <input className={inputClass} type="number" placeholder="12000" value={filters.altMax} onChange={set('altMax')} />
      </label>
      <span className="pb-1 text-[11px] text-slate-400">
        showing <span className="text-sky-300">{visible}</span> / {total} flights
      </span>
    </div>
  );
}
