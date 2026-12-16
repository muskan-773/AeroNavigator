import { apiUrl } from '../config';

/**
 * Thin fetch wrappers for the weather REST endpoints. Both accept an
 * AbortSignal so the overlay can cancel a stale viewport request the moment
 * the map moves again.
 */

export async function fetchPointWeather(latitude, longitude, signal) {
  const res = await fetch(apiUrl(`/api/weather?latitude=${latitude}&longitude=${longitude}`), { signal });
  if (!res.ok) throw new Error(`weather request failed (${res.status})`);
  return res.json(); // { latitude, longitude, stale, cached, weather, penalty }
}

export async function fetchWeatherGrid(bbox, step, signal) {
  const params = new URLSearchParams({
    lamin: bbox.south, lomin: bbox.west, lamax: bbox.north, lomax: bbox.east, step,
  });
  const res = await fetch(apiUrl(`/api/weather/grid?${params.toString()}`), { signal });
  if (!res.ok) throw new Error(`weather grid request failed (${res.status})`);
  return res.json(); // { count, latStep, lonStep, stale, cached, points }
}
