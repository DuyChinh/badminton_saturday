import { io } from 'socket.io-client';

// One shared connection to the /game namespace, authenticated with the member's JWT.
const API_URL = import.meta.env.VITE_API_URL || '/api';

function socketOrigin() {
  try {
    return new URL(API_URL, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

let socket = null;
let token = null;
let rtt = 120;
let pingTimer = null;

export function getRtt() {
  return rtt;
}

// token: a guest's game token; without it the logged-in member's token is used.
export function connectGame(guestToken) {
  const t = guestToken || localStorage.getItem('badminton_token');
  if (!t) return null;
  if (socket && token === t) {
    if (!socket.connected) socket.connect();
    return socket;
  }
  closeGame();
  token = t;
  socket = io(`${socketOrigin()}/game`, {
    auth: { token: t },
    transports: ['websocket', 'polling'],
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });
  const ping = () => {
    if (!socket?.connected) return;
    const t0 = performance.now();
    socket.emit('net:ping', rtt, () => {
      const sample = performance.now() - t0;
      rtt = rtt * 0.7 + sample * 0.3;
    });
  };
  socket.on('connect', ping);
  pingTimer = setInterval(ping, 2000);
  return socket;
}

export function closeGame() {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  token = null;
}
