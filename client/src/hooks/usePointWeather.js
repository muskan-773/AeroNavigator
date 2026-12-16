import { useEffect, useState } from 'react';
import { fetchPointWeather } from '../api/weather';

/**
 * Weather for a single geographic point (map click or selected flight
 * position). Null `latitude/longitude` disables the fetch and clears state;
 * every point change aborts the previous request.
 */
export function usePointWeather(latitude, longitude) {
  const [state, setState] = useState({ weather: null, penalty: null, loading: false, error: null });

  useEffect(() => {
    if (latitude == null || longitude == null) {
      setState({ weather: null, penalty: null, loading: false, error: null });
      return;
    }

    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    fetchPointWeather(latitude.toFixed(3), longitude.toFixed(3), controller.signal)
      .then((data) =>
        setState({ weather: data.weather, penalty: data.penalty, loading: false, error: null })
      )
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ weather: null, penalty: null, loading: false, error: 'Weather unavailable' });
      });

    return () => controller.abort();
  }, [latitude, longitude]);

  return state;
}
