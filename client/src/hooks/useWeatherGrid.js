import { useEffect, useRef, useState } from 'react';
import { fetchWeatherGrid } from '../api/weather';

/**
 * Viewport weather grid for the overlay.
 *
 * Behavior:
 * - fetching is debounced (map moves fire continuously otherwise);
 * - a newer viewport aborts the in-flight request for the previous one;
 * - the overlay is disabled below zoom 4 so world views never mint a request;
 * - grid step widens with altitude-out zoom to keep the point count small.
 */
const DEBOUNCE_MS = 600;
const MIN_OVERLAY_ZOOM = 4;

export function stepForZoom(zoom) {
  if (zoom >= 7) return 1;
  if (zoom >= 5) return 2.5;
  return 5;
}

export function useWeatherGrid({ enabled, viewport }) {
  const { bbox, zoom } = viewport || {};
  const [state, setState] = useState({ points: [], loading: false, error: null });
  const requestId = useRef(0);

  useEffect(() => {
    if (!enabled || !bbox || (zoom ?? 0) < MIN_OVERLAY_ZOOM) {
      setState({ points: [], loading: false, error: null });
      return;
    }

    const controller = new AbortController();
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const data = await fetchWeatherGrid(bbox, stepForZoom(zoom), controller.signal);
        if (id !== requestId.current) return; // a newer viewport superseded this response
        setState({ points: data.points || [], loading: false, error: null });
      } catch (err) {
        if (err.name === 'AbortError' || id !== requestId.current) return;
        setState({ points: [], loading: false, error: 'Weather overlay unavailable' });
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, bbox, zoom]);

  return { ...state, disabledBelowZoom: (zoom ?? 0) < MIN_OVERLAY_ZOOM };
}
