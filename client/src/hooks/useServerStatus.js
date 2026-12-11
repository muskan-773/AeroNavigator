import { useEffect, useState } from 'react';
import { socket } from '../sockets';
import { apiUrl } from '../config';

/**
 * REST health poll + Socket.IO connection state for the status panel. Reuses
 * the app's singleton socket — a second io() here would double server-side
 * connection counts and waste a websocket — so cleanup only detaches this
 * hook's listeners and never disconnects the shared connection.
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
        if (!cancelled) {
          const cadence = body.poller ? Math.round(body.poller.pollIntervalMs / 1000) : null;
          setRest(cadence ? `up (poll every ${cadence}s)` : `up (${body.nodeEnv})`);
        }
      } catch {
        if (!cancelled) setRest('down');
      }
    }

    pollHealth();
    const timer = setInterval(pollHealth, 15000);

    const onConnect = () => setSocketState(`connected (${socket.id})`);
    const onDisconnect = () => setSocketState('disconnected');
    const onConnectError = () => setSocketState('connection error');

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    if (socket.connected) onConnect();

    return () => {
      cancelled = true;
      clearInterval(timer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
    };
  }, []);

  return { rest, socket: socketState };
}
