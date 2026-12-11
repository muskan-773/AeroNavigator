import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { apiUrl } from '../config';

/**
 * Phase 1 wiring check: REST health poll + Socket.IO connection state.
 * In Phase 3 this hook grows into the live flight feed (viewport subscribe,
 * 'flights:update' events). The socket instance is created once per app.
 */
export function useServerStatus() {
  const [rest, setRest] = useState('checking');
  const [socketState, setSocketState] = useState('connecting');

  useEffect(() => {
    let cancelled = false;

    async function pollHealth() {
      try {
        const res = await fetch(apiUrl('/api/health'));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.json();
        if (!cancelled) setRest(`up (${body.nodeEnv}, uptime ${body.uptimeSeconds}s)`);
      } catch {
        if (!cancelled) setRest('down');
      }
    }

    pollHealth();
    const timer = setInterval(pollHealth, 15000);

    const socket = io(API_URL || undefined, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => !cancelled && setSocketState(`connected (${socket.id})`));
    socket.on('disconnect', () => !cancelled && setSocketState('disconnected'));
    socket.on('connect_error', () => !cancelled && setSocketState('connection error'));

    return () => {
      cancelled = true;
      clearInterval(timer);
      socket.disconnect();
    };
  }, []);

  return { rest, socket: socketState };
}
