// Shuttle physics, line calls and scoring shared by the bot mode and online mode.
// Units are metres and seconds. x runs along the court (net at x = 0, the left/near player
// owns x < 0), y is height, z runs across the court. A player facing +x has +z on the right.
//
// KEEP IN SYNC with badminton_saturday_be/src/game/physics.js: the server replays
// every flight with the same step function to judge the rally, so any change to
// DT, GRAVITY, DRAG, NET_H, the court lines or stepShuttle must be made in both files.

export const DT = 1 / 120;
export const GRAVITY = 9.8;
export const DRAG = 0.215; // quadratic drag: terminal velocity ~ 6.75 m/s like a real feather shuttle
export const NET_H = 1.55;
export const HALF = 6.7; // back boundary line, measured from the net
export const SHORT_SERVICE = 1.98;
export const DOUBLES_LONG_SERVICE = 5.94;
export const SINGLES_Z = 2.59; // singles sideline, measured from the centre line
export const DOUBLES_Z = 3.05;
export const LINE_TOLERANCE = 0.02; // the line is in
export const MAX_FLIGHT_TICKS = 120 * 10;

export function stepShuttle(s) {
  const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz);
  const k = DRAG * speed;
  s.vx -= k * s.vx * DT;
  s.vy -= (GRAVITY + k * s.vy) * DT;
  s.vz -= k * s.vz * DT;
  const px = s.x;
  const py = s.y;
  s.x += s.vx * DT;
  s.y += s.vy * DT;
  s.z += s.vz * DT;
  if (!s.net && ((px < 0 && s.x >= 0) || (px > 0 && s.x <= 0))) {
    const f = px / (px - s.x);
    const yc = py + (s.y - py) * f;
    if (yc < NET_H) {
      s.net = true;
      s.x = px > 0 ? 0.04 : -0.04;
      s.vx = -s.vx * 0.06;
      s.vz *= 0.3;
      s.vy = Math.min(s.vy, 0) * 0.3;
    }
  }
  if (s.y <= 0) {
    s.y = 0;
    s.landed = true;
  }
}

export function simulateFlight(x, y, z, vx, vy, vz, maxTicks = MAX_FLIGHT_TICKS) {
  const s = { x, y, z, vx, vy, vz, net: false, landed: false };
  let apex = y;
  let t = 0;
  while (!s.landed && t < maxTicks) {
    stepShuttle(s);
    t++;
    if (s.y > apex) apex = s.y;
  }
  return { ticks: t, x: s.x, z: s.z, net: s.net, apex };
}

// +z is on the right of team 0 (slots 0, 2 facing +x); team 1 (slots 1, 3) faces -x so their right is -z.
export const teamOf = (i) => i & 1;
export const partnerOf = (i, matchType = 'singles') => (matchType === 'doubles' ? i ^ 2 : -1);
export const rightSign = (i) => ((i & 1) === 0 ? 1 : -1);

// Service courts: even score serves from the right court, odd from the left, and the
// serve must land in the diagonally opposite court. Returns the z sign of both courts
// plus the exact long-service & sideline bounds for singles vs doubles.
export function serviceCourts(server, serverPoints, matchType = 'singles') {
  const isDoubles = matchType === 'doubles';
  const standSign = rightSign(server) * (serverPoints % 2 === 0 ? 1 : -1);
  return {
    standSign,
    targetSign: -standSign,
    longLine: isDoubles ? DOUBLES_LONG_SERVICE : HALF,
    sideZ: isDoubles ? DOUBLES_Z : SINGLES_Z,
    matchType: isDoubles ? 'doubles' : 'singles',
  };
}

// Who wins the rally once the shuttle lands. hitter: slot or team index (team 0 = near/left, team 1 = far/right).
// serveTarget: the z sign of the service court the serve must land in, or null in a rally.
// matchType: 'singles' | 'doubles' (doubles uses wide sidelines DOUBLES_Z and shorter serve back line DOUBLES_LONG_SERVICE).
// margin < 0 means inside the court by that much, > 0 means out by that much.
export function judgeLanding(landX, landZ, net, hitter, serveTarget = null, matchType = 'singles') {
  const hitterTeam = teamOf(hitter);
  const hitterSign = hitterTeam === 0 ? -1 : 1;
  const fault = (reason, margin, line) => ({ winner: 1 - hitterTeam, reason, margin, line });
  if (net || landX === 0 || Math.sign(landX) === hitterSign) return fault('net', null, null);
  const d = Math.abs(landX);
  const az = Math.abs(landZ);
  const T = LINE_TOLERANCE;
  const isServe = serveTarget != null;
  const isDoubles = matchType === 'doubles';
  const sideLimit = isDoubles ? DOUBLES_Z : SINGLES_Z;
  const backLimit = isServe && isDoubles ? DOUBLES_LONG_SERVICE : HALF;
  const backLine = isServe && isDoubles ? 'longServe' : 'back';
  const zIn = isServe ? landZ * serveTarget : null; // distance into the correct service court
  const outs = [];
  if (d > backLimit + T) outs.push(['out', d - backLimit, backLine]);
  if (az > sideLimit + T) outs.push(['out', az - sideLimit, 'side']);
  if (isServe && d < SHORT_SERVICE - T) outs.push(['short', SHORT_SERVICE - d, 'short']);
  if (isServe && zIn < -T) outs.push(['wrongCourt', -zIn, 'centre']);
  if (outs.length) {
    outs.sort((a, b) => b[1] - a[1]);
    return fault(outs[0][0], outs[0][1], outs[0][2]);
  }
  const dists = [
    [backLimit - d, backLine],
    [sideLimit - az, 'side'],
  ];
  if (isServe) dists.push([d - SHORT_SERVICE, 'short'], [zIn, 'centre']);
  dists.sort((a, b) => a[0] - b[0]);
  return { winner: hitterTeam, reason: 'in', margin: -dists[0][0], line: dists[0][1] };
}

// ---------------------------------------------------------------- scoring

export const FORMATS = {
  quick: { id: 'quick', points: 11, cap: 15, gamesToWin: 1, label: '1 ván · 11 điểm' },
  standard: { id: 'standard', points: 21, cap: 30, gamesToWin: 1, label: '1 ván · 21 điểm' },
  bo3: { id: 'bo3', points: 11, cap: 15, gamesToWin: 2, label: 'Thắng 2/3 ván · 11 điểm' },
};

// Resolve exact serverSlot & receiverSlot (0..3) from team server, score parity, and each slot's courtSide (+1 right / -1 left).
export function syncServeSlots(sc) {
  const srvTeam = teamOf(sc.server);
  if (sc.matchType !== 'doubles') {
    sc.serverSlot = srvTeam;
    sc.receiverSlot = 1 - srvTeam;
    return;
  }
  const wantBox = sc.points[srvTeam] % 2 === 0 ? 1 : -1;
  const sA = srvTeam;
  const sB = srvTeam + 2;
  sc.serverSlot = sc.courtSide[sA] === wantBox ? sA : sB;
  const rTeam = 1 - srvTeam;
  const rA = rTeam;
  const rB = rTeam + 2;
  // Right box (+1) always serves diagonally to the opponent's right box (+1); left (-1) to left (-1).
  sc.receiverSlot = sc.courtSide[rA] === wantBox ? rA : rB;
}

export function createScore(formatId = 'quick', firstServer = 0, matchType = 'singles') {
  const format = FORMATS[formatId] || FORMATS.quick;
  const srvTeam = teamOf(firstServer);
  const sc = {
    format,
    matchType: matchType === 'doubles' ? 'doubles' : 'singles',
    points: [0, 0],
    games: [0, 0],
    history: [],
    server: srvTeam,
    courtSide: [1, 1, -1, -1], // +1 = right (even) box, -1 = left (odd) box for slots [0, 1, 2, 3]
    serverSlot: srvTeam,
    receiverSlot: 1 - srvTeam,
    over: false,
    winner: null,
    intervalTaken: false,
    streak: { who: null, n: 0 },
  };
  syncServeSlots(sc);
  return sc;
}

// Rally-point scoring: the rally winner scores and serves next.
// BWF doubles rotation: only the serving side swaps left/right courts when retaining serve.
export function addPoint(sc, w) {
  const winTeam = teamOf(w);
  const prevServerTeam = teamOf(sc.server);
  const f = sc.format;
  sc.points[winTeam]++;
  sc.server = winTeam;
  if (sc.matchType === 'doubles' && winTeam === prevServerTeam) {
    sc.courtSide[winTeam] *= -1;
    sc.courtSide[winTeam + 2] *= -1;
  }
  if (sc.streak.who === winTeam) sc.streak.n++;
  else sc.streak = { who: winTeam, n: 1 };
  const a = sc.points[winTeam];
  const b = sc.points[1 - winTeam];
  const res = { gameWon: false, matchWon: false, interval: false };
  if ((a >= f.points && a - b >= 2) || a >= f.cap) {
    res.gameWon = true;
    sc.games[winTeam]++;
    sc.history.push([sc.points[0], sc.points[1]]);
    if (sc.games[winTeam] >= f.gamesToWin) {
      sc.over = true;
      sc.winner = winTeam;
      res.matchWon = true;
    } else {
      sc.points = [0, 0];
      sc.intervalTaken = false;
      if (sc.matchType === 'doubles') sc.courtSide = [1, 1, -1, -1];
    }
  } else if (!sc.intervalTaken && a === Math.ceil(f.points / 2)) {
    sc.intervalTaken = true;
    res.interval = true;
  }
  syncServeSlots(sc);
  return res;
}

export function pointStatus(sc, i) {
  if (sc.over) return null;
  const f = sc.format;
  const a = sc.points[i] + 1;
  const b = sc.points[1 - i];
  const wouldWin = (a >= f.points && a - b >= 2) || a >= f.cap;
  if (!wouldWin) return null;
  return sc.games[i] + 1 >= f.gamesToWin ? 'match' : 'game';
}
