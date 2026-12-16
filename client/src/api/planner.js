import { apiUrl } from '../config';

/** Static airport catalog (small enough to fetch once and filter client-side). */
export async function fetchAirports(signal) {
  const res = await fetch(apiUrl('/api/airports?limit=100'), { signal });
  if (!res.ok) throw new Error(`airports request failed (${res.status})`);
  return res.json(); // { count, total, airports }
}

export async function planRoute({ origin, destination, weatherWeight }, signal) {
  const res = await fetch(apiUrl('/api/routes/plan'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin, destination, weatherWeight }),
    signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `route planning failed (${res.status})`);
  }
  return res.json();
}
