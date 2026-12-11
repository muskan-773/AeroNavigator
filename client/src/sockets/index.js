import { io } from 'socket.io-client';
import { API_URL } from '../config';

/**
 * Singleton socket shared by the whole app, so map, status panel, and the
 * route planner reuse one websocket instead of opening one per component.
 */
export const socket = io(API_URL || undefined, {
  transports: ['websocket', 'polling'],
  autoConnect: true,
});

/**
 * Remembers the last viewport subscription so a Socket.IO reconnect can
 * replay it: after a reconnect the server sees a brand-new session with no
 * room membership, and replaying viewport:subscribe re-joins rooms and
 * triggers a fresh flights:snapshot.
 */
let lastBbox = null;

socket.on('connect', () => {
  if (lastBbox) socket.emit('viewport:subscribe', lastBbox);
});

export function subscribeViewport(bbox) {
  lastBbox = bbox;
  socket.emit('viewport:subscribe', bbox, (ack) => {
    if (!ack?.ok) console.warn('viewport:subscribe rejected', ack);
  });
}

export function clearViewport() {
  lastBbox = null;
  socket.emit('viewport:unsubscribe');
}
