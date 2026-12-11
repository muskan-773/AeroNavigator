import { io } from 'socket.io-client';
import { API_URL } from '../config';

/**
 * Singleton socket shared by the whole app, so map, panels, and the route
 * planner reuse one websocket instead of opening one per component.
 */
export const socket = io(API_URL || undefined, {
  transports: ['websocket', 'polling'],
  autoConnect: true,
});
