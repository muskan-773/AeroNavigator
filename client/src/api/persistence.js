import { apiUrl } from '../config';

async function jsonFetch(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `request failed (${res.status})`);
  }
  return res.json();
}

export function fetchSavedRoutes() {
  return jsonFetch(apiUrl('/api/saved-routes?limit=20'));
}

export function saveSavedRoute(payload) {
  return jsonFetch(apiUrl('/api/saved-routes'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteSavedRoute(id) {
  return jsonFetch(apiUrl(`/api/saved-routes/${encodeURIComponent(id)}`), { method: 'DELETE' });
}

export function recordHistory(type, query) {
  return jsonFetch(apiUrl('/api/history'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, query }),
  });
}

export function fetchHistory() {
  return jsonFetch(apiUrl('/api/history?limit=10'));
}

export function clearHistory() {
  return jsonFetch(apiUrl('/api/history'), { method: 'DELETE' });
}
