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
let samples = [];
let pingSentAt = 0; // 0 when no ping is waiting for its answer

export function getRtt() {
  return rtt;
}

// For display: climbs while an answer is overdue, so a stall shows at once. null until measured.
export function getPing() {
  if (!socket?.connected || !samples.length) return null;
  return Math.round(Math.max(rtt, pingSentAt ? performance.now() - pingSentAt : 0));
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
  // A quick burst on connect, then once a second. The median ignores one-off stalls.
  const ping = () => {
    if (!socket?.connected || (pingSentAt && performance.now() - pingSentAt < 5000)) return;
    const t0 = performance.now();
    pingSentAt = t0;
    socket.emit('net:ping', rtt, () => {
      if (pingSentAt !== t0) return;
      pingSentAt = 0;
      samples.push(performance.now() - t0);
      if (samples.length > 9) samples.shift();
      rtt = [...samples].sort((a, b) => a - b)[samples.length >> 1];
      if (samples.length < 5) ping();
    });
  };
  socket.on('connect', () => {
    samples = [];
    pingSentAt = 0;
    ping();
  });
  pingTimer = setInterval(ping, 1000);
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
  samples = [];
  pingSentAt = 0;
}
