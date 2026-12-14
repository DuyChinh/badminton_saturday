import { stepShuttle, HALF, NET_H, MAX_FLIGHT_TICKS } from './physics.js';

// d = target landing distance past the net on the opponent's side.
export const SHOT_INFO = {
  smash: { label: 'ĐẬP CẦU', color: '#FF6B3D' },
  jumpSmash: { label: 'JUMP SMASH', color: '#FF3D5A' },
  clear: { label: 'PHÔNG CẦU', color: '#5EEAD4' },
  attackClear: { label: 'PHÔNG TẤN CÔNG', color: '#5EEAD4' },
  kill: { label: 'CHẶN LƯỚI', color: '#FF6B3D' },
  drive: { label: 'TẠT CẦU', color: '#FFD166' },
  lift: { label: 'LỐP CẦU', color: '#A0C4FF' },
  drop: { label: 'BỎ NHỎ', color: '#C4B5FD' },
  slice: { label: 'CHẶT CẦU', color: '#C4B5FD' },
  net: { label: 'CẦU LƯỚI', color: '#E9D5FF' },
  block: { label: 'CHẶN CẦU', color: '#A0C4FF' },
  serveHigh: { label: 'GIAO CẦU CAO', color: '#E8F4EE' },
  serveShort: { label: 'GIAO CẦU NGẮN', color: '#E8F4EE' },
};

const deg = Math.PI / 180;

export const AIM_SIDE = 1.85; // lateral target when aiming down a line (singles sideline is 2.59)
export const AIM_SIDE_DOUBLES = 2.45; // lateral target in doubles (doubles sideline is 3.05)

// Steepest straight line over the tape from the contact point, plus room for the arc to drop.
function minClimb(x, y, extra) {
  const a = Math.atan2(NET_H + 0.25 - y, Math.max(0.05, Math.abs(x))) + extra * deg;
  return Math.min(72 * deg, a);
}

function gauss(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// The stroke is solved in the vertical plane from the contact point toward the aim point on the
// other side. planShot sets this up; the solvers below only search speed or elevation.
const AIM = { z0: 0, zt: 0, hx: 1, hz: 0 };

function setHeading(x0, dir, d) {
  const dx = dir * d - x0;
  const dz = AIM.zt - AIM.z0;
  const len = Math.hypot(dx, dz) || 1;
  AIM.hx = dx / len;
  AIM.hz = dz / len;
}

// Distance past the net along x (negative = fell short or crossed lower than NET_H + margin).
function reach(x0, y0, dir, angle, speed, margin0) {
  // Met right at the net there is no room to arc over it: only require clearing the tape.
  const margin = margin0 * Math.min(1, Math.abs(x0) / 1.5);
  const c = Math.cos(angle) * speed;
  const s = { x: x0, y: y0, z: AIM.z0, vx: AIM.hx * c, vy: Math.sin(angle) * speed, vz: AIM.hz * c, net: false, landed: false };
  let t = 0;
  while (!s.landed && t < MAX_FLIGHT_TICKS) {
    const px = s.x;
    const py = s.y;
    stepShuttle(s);
    t++;
    if (!s.net && px * dir < 0 && s.x * dir >= 0) {
      const yc = py + (s.y - py) * (px / (px - s.x));
      if (yc < NET_H + margin) return -10;
    }
  }
  if (s.net) return -10;
  return s.x * dir;
}

function solveSpeed(x0, y0, dir, angle, d, margin = 0.12) {
  setHeading(x0, dir, d);
  let lo = 0.5;
  let hi = 80;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (reach(x0, y0, dir, angle, mid, margin) < d) lo = mid;
    else hi = mid;
  }
  return hi;
}

function solveAngle(x0, y0, dir, speed, d, margin = 0.15) {
  setHeading(x0, dir, d);
  let lo = -70 * deg;
  let hi = 40 * deg;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (reach(x0, y0, dir, mid, speed, margin) < d) lo = mid;
    else hi = mid;
  }
  return hi;
}

// Pick the stroke from where the shuttle is met and which button was pressed.
// kind: 'power' | 'soft'; mod: +1 pushing toward the net, -1 pulling back, 0 neutral.
export function chooseShot({ kind, mod, contactY, contactX, airborne, serve }) {
  if (serve) return kind === 'soft' ? 'serveShort' : 'serveHigh';
  const nearNet = Math.abs(contactX) < 2.3;
  if (kind === 'power') {
    if (Math.abs(contactX) < 1.6 && contactY >= NET_H + 0.05 && mod >= 0) return 'kill';
    if (contactY >= 2.2 && (airborne || mod > 0)) return airborne ? 'jumpSmash' : 'smash';
    if (contactY >= 1.55) return mod > 0 ? 'attackClear' : 'clear';
    if (contactY >= 0.85 && mod > 0 && Math.abs(contactX) < 4.6) return 'drive';
    return 'lift';
  }
  if (contactY >= 1.9) return mod > 0 ? 'slice' : 'drop';
  if (nearNet) return 'net';
  return 'block';
}

// Returns launch velocity for a stroke. quality (0..1) comes from swing timing and widens the error.
// aimD lets the bot pick its own depth; humans get a random depth inside the stroke's band.
// aimZ is the lateral target on the far side (world z); it gets a timing-dependent error too.
export function planShot({ shot, x, y, z = 0, dir, mod = 0, quality = 0.7, stamina = 100, powerMul = null, rng = Math.random, aimD = null, aimZ = 0, doubles = false }) {
  const isServe = shot === 'serveShort' || shot === 'serveHigh';
  const err = 1 - quality;
  AIM.z0 = z;
  // Serves are a fundamental technique: keep lateral jitter tight so serves stay inside the diagonal box
  AIM.zt = aimZ + gauss(rng) * (isServe ? 0.035 + 0.14 * err * err : 0.08 + 0.55 * err * err);
  const pick = (a, b) => (aimD != null ? Math.min(b + 0.25, Math.max(a - 0.25, aimD)) : a + (b - a) * rng());
  const depthErr = gauss(rng) * (isServe ? 0.04 + 0.22 * err * err : 0.1 + 0.95 * err * err);
  const angErr = gauss(rng) * (isServe ? 0.22 + 0.9 * Math.pow(err, 1.5) : 0.6 + 3.6 * Math.pow(err, 1.5)) * deg;
  const perfect = quality >= 0.82;
  // powerMul (engine: tiredness and gear) replaces the old stamina factor when given
  const staminaF = powerMul ?? 0.84 + 0.16 * Math.min(1, stamina / 100);
  let angle;
  let speed;
  let d;

  switch (shot) {
    case 'smash':
    case 'jumpSmash': {
      const base = shot === 'jumpSmash' ? 50 : 42;
      speed = base * staminaF * (perfect ? 1.07 : 0.93 + 0.07 * quality);
      d = mod > 0 ? pick(2.2, 3.8) : pick(3.0, 5.4);
      d += depthErr;
      angle = solveAngle(x, y, dir, speed, d) + angErr;
      break;
    }
    case 'kill': {
      speed = 30 * staminaF * (perfect ? 1.06 : 0.94 + 0.06 * quality);
      d = pick(1.4, 3.6) + depthErr * 0.6;
      angle = solveAngle(x, y, dir, speed, d, 0.05) + angErr * 0.7;
      break;
    }
    case 'clear':
    case 'attackClear': {
      angle = (shot === 'attackClear' ? 26 : mod < 0 ? 46 : 38) * deg;
      d = shot === 'attackClear' ? pick(5.1, 6.15) : pick(5.4, 6.3);
      d += depthErr;
      speed = solveSpeed(x, y, dir, angle, d);
      angle += angErr * 0.5;
      break;
    }
    case 'drive': {
      speed = 27 * staminaF * (perfect ? 1.05 : 0.95 + 0.05 * quality);
      d = pick(3.8, 5.7) + depthErr;
      angle = solveAngle(x, y, dir, speed, d, 0.1);
      // Met low, a full-power drive has to climb over the net and sails long: take pace off.
      for (let i = 0; i < 6 && reach(x, y, dir, angle, speed, 0.1) > d + 0.3; i++) {
        speed *= 0.86;
        angle = solveAngle(x, y, dir, speed, d, 0.1);
      }
      angle += angErr * 0.6;
      break;
    }
    case 'lift': {
      angle = Math.max((mod < 0 ? 58 : 50) * deg, minClimb(x, y, 14));
      d = pick(5.3, 6.3) + depthErr;
      speed = solveSpeed(x, y, dir, angle, d);
      angle += angErr * 0.5;
      break;
    }
    case 'drop':
    case 'slice': {
      d = shot === 'slice' ? pick(0.9, 2.2) : pick(0.6, 1.9);
      d += depthErr * 0.7;
      if (shot === 'slice') {
        speed = 24 * staminaF;
        angle = solveAngle(x, y, dir, speed, d, 0.18) + angErr;
      } else {
        angle = 10 * deg;
        speed = solveSpeed(x, y, dir, angle, d, 0.2);
        angle += angErr;
      }
      break;
    }
    case 'net': {
      angle = Math.max(62 * deg, minClimb(x, y, 10));
      d = pick(0.25, 0.95) + depthErr * 0.5;
      speed = solveSpeed(x, y, dir, angle, Math.max(0.12, d), 0.08);
      angle += angErr * 0.8;
      break;
    }
    case 'block': {
      angle = Math.max(32 * deg, minClimb(x, y, 12));
      d = pick(1.0, 2.3) + depthErr * 0.7;
      speed = solveSpeed(x, y, dir, angle, d, 0.2);
      angle += angErr;
      break;
    }
    case 'serveShort': {
      // Guarantee clean net clearance even from doubles close-to-T serve position & varied 3D hand bone heights
      angle = Math.max((doubles ? 22 : 24) * deg, minClimb(x, y, doubles ? 8 : 9));
      d = (doubles ? pick(2.34, 2.86) : pick(2.38, 3.05)) + depthErr * 0.35;
      speed = solveSpeed(x, y, dir, angle, d, 0.16);
      angle += angErr * 0.25;
      break;
    }
    case 'serveHigh':
    default: {
      // Doubles flick serve lands safely before DOUBLES_LONG_SERVICE (5.94m); singles deep serve inside HALF (6.7m)
      angle = Math.max((doubles ? 38 : 50) * deg, minClimb(x, y, 12));
      d = (doubles ? pick(4.92, 5.48) : pick(5.55, 6.22)) + depthErr * (doubles ? 0.35 : 0.45);
      speed = solveSpeed(x, y, dir, angle, d, 0.16);
      angle += angErr * 0.25;
      break;
    }
  }

  speed *= 1 + gauss(rng) * 0.012 * err;
  const c = Math.cos(angle) * speed;
  return { vx: AIM.hx * c, vy: Math.sin(angle) * speed, vz: AIM.hz * c, speed, perfect, shot };
}

// Broadcast-style speed readout. The model's shuttle is slower than a real one at the racket
// because drag is applied from the first frame, so scale it into the range fans expect.
export const toKmh = (speed) => Math.round(speed * 3.6 * 1.85);

export const isAttack = (shot) => shot === 'smash' || shot === 'jumpSmash' || shot === 'slice' || shot === 'drive' || shot === 'kill';
export { HALF };
