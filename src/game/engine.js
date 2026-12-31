import { DT, stepShuttle, simulateFlight, judgeLanding, createScore, addPoint, pointStatus, serviceCourts, syncServeSlots, rightSign, teamOf } from './physics.js';
import { chooseShot, planShot, AIM_SIDE, AIM_SIDE_DOUBLES } from './shots.js';

export const P = {
  speed: 5.1,
  accel: 40,
  airControl: 0.55,
  jumpV: 3.9,
  gravity: 11,
  minX: 0.32,
  maxX: 7.3,
  maxZ: 3.4,
  shoulder: 1.42,
  reach: 1.24,
  lunge: 1.6,
  swingTime: 0.32,
  windowStart: 0.02,
  windowEnd: 0.26,
  sweet: 0.11,
  cooldown: 0.08,
  aimBuffer: 0.42, // seconds a quick tap of A/D or W/S stays armed for the next stroke
  serveX: 2.9,
  baseX: 3.3,
};

// Two stamina bars, both 0..100:
//  energy - lasts the whole match. Every stroke, smash, jump and sprint costs a little; it only
//           comes back a bit between points and games, or all at once with a Revive. Below
//           ENERGY_SOFT the player gets slower and hits weaker.
//  breath - one rally's worth. Drains fast during a long rally and is full again at each serve.
//           The emptier it is, the weaker and less accurate the shots.
// Gear 'endurance' (percent) slows both drains.
export const STAMINA = {
  energyHit: 0.36,
  energySmash: 1.1,
  energyJump: 0.9,
  energyRun: 0.13, // per second at full speed
  energyPointRegen: 0.4, // per second between rallies
  energyGameRegen: 12,
  ENERGY_SOFT: 50,
  breathHit: 4,
  breathSmash: 7,
  breathJump: 4,
  breathRun: 4.5, // per second at full speed
  breathIdleRegen: 3, // per second, standing still mid-rally
};
const MAX_LAUNCH = 55.5; // just under the server's speed cap, so both sides see the same flight

const REPLAY_TICKS = 160;
const REPLAY_EXTRA = 1.6; // seconds a replay adds to the pause after a point

// Racket reach: a sphere around the shoulders for overhead and side strokes, plus a low
// lunge zone around the body for pick-ups at the net and wide defence.
export function inReachZone(px, py, pz, dir, sx, sy, sz, shrink = 0) {
  if (sy <= py + 0.08) return false;
  const dx = sx - px;
  const dz = sz - pz;
  const dy = sy - (py + P.shoulder);
  const r = P.reach - shrink;
  if (dx * dx + dy * dy + dz * dz <= r * r) return true;
  return dx * dir >= -0.3 && Math.hypot(dx, dz) <= P.lunge - shrink && sy <= py + 1.3;
}

// Inputs are in world axes: mx toward +x, mz toward +z, both -1..1 (keyboard or joystick).
export function newInput() {
  return { mx: 0, mz: 0, jump: false, power: false, soft: false, smash: false, aimD: null, aimZ: null };
}

function makePlayer(idx, isDoubles = false) {
  const team = teamOf(idx);
  const side = team === 0 ? -1 : 1;
  const initZ = isDoubles ? rightSign(idx) * (idx < 2 ? 1.25 : -1.25) : 0;
  return {
    idx,
    team,
    side,
    dir: -side,
    x: side * P.baseX,
    y: 0,
    z: initZ,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    swing: null,
    cd: 0,
    aimLat: 0,
    aimLatT: 0,
    aimFwd: 0,
    aimFwdT: 0,
    energy: 100,
    breath: 100,
    gear: null, // { power, control, speed, endurance } percent bonuses, or null
    autoRevive: false, // bots drink a Revive by themselves when worn out
    run: 0,
    celebrate: 0,
    slump: 0,
    tx: side * P.baseX, // remote puppet target
    tz: initZ,
  };
}

function emptyStats() {
  return { smashes: 0, maxSmash: 0, winners: 0, errors: 0, perfects: 0, points: 0 };
}

// Online: how far to fast-forward a relayed stroke, in ticks. lagMs is hitter -> server, rttMs is ours.
// A little of the delay is kept back so the receiver gets more time to react; the server's landing
// grace (220 ms + half the round trip) leaves plenty of room for it.
export function netForwardTicks(lagMs, rttMs) {
  const total = Math.max(0, lagMs + rttMs / 2);
  return Math.round(((total - Math.min(60, total * 0.4)) / 1000) * 120);
}

export class Engine {
  // mode 'local': this engine judges rallies and keeps score (bot matches).
  // mode 'online': localSlots are driven by this browser (player 0 + any host-simulated bot slots); other slots are network puppets.
  // matchType: 'singles' (2 players) | 'doubles' (4 players: slots 0,2 = Team 0; slots 1,3 = Team 1).
  constructor({ mode = 'local', matchType = 'singles', format = 'quick', firstServer = 0, localSlots = null, onEvent = () => {}, onLocalHit = () => {}, rng = Math.random }) {
    this.mode = mode;
    this.matchType = matchType === 'doubles' ? 'doubles' : 'singles';
    this.isDoubles = this.matchType === 'doubles';
    const count = this.isDoubles ? 4 : 2;
    this.localSlots = new Set(
      localSlots || (mode === 'online' ? [0] : Array.from({ length: count }, (_, i) => i))
    );
    this.onEvent = onEvent;
    this.onLocalHit = onLocalHit;
    this.rng = rng;
    this.players = Array.from({ length: count }, (_, i) => makePlayer(i, this.isDoubles));
    this.inputs = Array.from({ length: count }, () => newInput());
    this.shuttle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, active: false, landed: false, net: false, tick: 0, lastHitter: null, serve: false, serveTarget: null, shot: null, seq: 0, predict: null };
    this.serveHandPos = Array(count).fill(null); // live world position of each player's left hand bone during serve ready
    this.catchUp = null; // online: the drawn shuttle runs along its path to where the real one already is
    this.landWait = 0; // online: a landing held back while the other side's return may still be on its way
    this.netDelay = 0; // online: seconds a reply can take to reach us
    this.trail = [];
    this.score = createScore(format, firstServer, this.matchType);
    this.courts = null;
    this.stats = Array.from({ length: count }, () => emptyStats());
    this.rallyHits = 0;
    this.longestRally = 0;
    this.phase = 'countdown';
    this.phaseT = 0;
    this.countdown = 3;
    this.time = 0;
    this.acc = 0;
    this.frames = [];
    this.replay = null;
    this.highlights = []; // best replays of the match, for the end-of-match reel
    this.revived = new Set(); // `${idx}:${gameNo}`: one Revive per player per game
    this.reel = null;
    this.lastHit = null;
    this.lastLocalLaunch = null;
    this.judgeTimer = -1;
    this.nextTimer = -1;
    this.paused = false;
  }

  // ------------------------------------------------------------ public API

  update(realDt) {
    if (this.paused) return;
    const dt = Math.min(realDt, this.mode === 'online' ? 0.5 : 0.1); // online never falls behind the server
    if (this.replay) {
      this.replay.pos += dt * 120 * this.replay.speed;
      if (this.replay.pos >= this.replay.frames.length - 1) {
        this.replay = null;
        if (this.reel) this.nextReelClip();
      }
    }
    this.acc += dt;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.tick();
    }
  }

  // ---- stamina, gear, Revive
  drain(p, energy, breath) {
    const keep = 1 - (p.gear?.endurance || 0) / 100;
    p.energy = Math.max(0, p.energy - energy * keep);
    p.breath = Math.max(0, p.breath - breath * keep);
  }

  // 0 while fresh, up to 1 when the bar is empty
  tiredness(p) {
    const e = p.energy < STAMINA.ENERGY_SOFT ? (STAMINA.ENERGY_SOFT - p.energy) / STAMINA.ENERGY_SOFT : 0;
    const b = p.breath < 60 ? (60 - p.breath) / 60 : 0;
    return { e, b };
  }

  moveMul(p) {
    const { e, b } = this.tiredness(p);
    return (1 - 0.14 * e) * (1 - 0.08 * b) * (1 + (p.gear?.speed || 0) / 100);
  }

  powerMul(p) {
    const { e, b } = this.tiredness(p);
    return (1 - 0.1 * e) * (1 - 0.18 * b) * (1 + (p.gear?.power || 0) / 100);
  }

  controlMul(p) {
    const { e, b } = this.tiredness(p);
    return (1 - 0.12 * e) * (1 - 0.25 * b);
  }

  setGear(idx, gear) {
    this.players[idx].gear = gear || null;
  }

  // Sync live world-space coordinates from the server's 3D left-hand bone so release matches 1:1 with zero snap
  setServeHandPos(idx, x, y, z) {
    if (idx < 0 || idx >= this.players.length) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    this.serveHandPos[idx] = { x, y, z };
    if (this.phase === 'serve' && this.score.serverSlot === idx) {
      this.shuttle.x = x;
      this.shuttle.y = y;
      this.shuttle.z = z;
    }
  }

  canRevive(idx) {
    return !this.score.over && this.phase !== 'rally' && !this.revived.has(`${idx}:${this.score.history.length}`);
  }

  // Full energy and breath. Online, call it when the server confirms the purchase.
  drinkRevive(idx) {
    const p = this.players[idx];
    this.revived.add(`${idx}:${this.score.history.length}`);
    p.energy = 100;
    p.breath = 100;
    this.onEvent('revive', { player: idx, x: p.x, z: p.z });
  }

  startServe(server, opts = {}) {
    const srvTeam = teamOf(server);
    this.score.server = srvTeam;
    if (Array.isArray(opts.courtSide) && opts.courtSide.length === 4) {
      this.score.courtSide = [...opts.courtSide];
    }
    syncServeSlots(this.score);
    if (opts.serverSlot != null) this.score.serverSlot = opts.serverSlot;
    if (opts.receiverSlot != null) this.score.receiverSlot = opts.receiverSlot;
    const srvSlot = this.score.serverSlot;
    const rcvSlot = this.score.receiverSlot;

    for (const p of this.players) {
      p.breath = 100;
      if (p.autoRevive && p.energy < 30 && this.canRevive(p.idx)) this.drinkRevive(p.idx);
    }
    this.courts = serviceCourts(srvTeam, this.score.points[srvTeam], this.matchType);
    this.phase = 'serve';
    this.phaseT = 0;
    this.serveHandPos = Array(this.players.length).fill(null);
    this.replay = null;
    this.rallyHits = 0;
    const s = this.shuttle;
    s.active = false;
    s.landed = false;
    s.net = false;
    s.lastHitter = null;
    s.serve = false;
    s.shot = null;
    s.predict = null;
    this.trail = [];
    this.catchUp = null;
    this.landWait = 0;
    for (const p of this.players) {
      if (p.net) p.net.buf.length = 0;
      if (this.isDoubles) {
        if (p.idx === srvSlot) {
          // Doubles server stands close to the short-service T inside their active service box
          p.x = p.side * 2.3;
          p.z = this.courts.standSign * 0.68;
        } else if (p.team === srvTeam) {
          // Server's partner stands behind in the opposite half ready to cover deep returns
          p.x = p.side * 4.35;
          p.z = -this.courts.standSign * 0.72;
        } else if (p.idx === rcvSlot) {
          // Designated receiver stands poised inside the diagonally opposite doubles box
          p.x = p.side * 2.8;
          p.z = this.courts.targetSign * 1.15;
        } else {
          // Receiver's partner covers the back/opposite half of the receiving side
          p.x = p.side * 4.25;
          p.z = -this.courts.targetSign * 1.15;
        }
      } else {
        const serving = p.idx === srvSlot;
        p.x = p.side * (serving ? P.serveX : P.serveX + 0.3);
        p.z = (serving ? this.courts.standSign : this.courts.targetSign) * (serving ? 0.55 : 0.9);
      }
      p.tx = p.x;
      p.tz = p.z;
      p.y = 0;
      p.vx = 0;
      p.vz = 0;
      p.vy = 0;
      p.onGround = true;
      p.swing = null;
      p.cd = 0;
      p.aimLat = 0;
      p.aimLatT = 0;
      p.aimFwd = 0;
      p.aimFwdT = 0;
      p.celebrate = 0;
      p.slump = 0;
      const inp = this.inputs[p.idx];
      if (inp) {
        inp.power = false;
        inp.soft = false;
        inp.smash = false;
        inp.jump = false;
      }
    }
    this.onEvent('serve', { server: srvTeam, serverSlot: srvSlot, receiverSlot: rcvSlot, courts: this.courts, matchType: this.matchType });
  }

  // Online: a remote slot's stroke as relayed by the server, already in local coordinates.
  applyRemoteHit(h, forwardTicks) {
    const s = this.shuttle;
    const slot = h.hitter != null && this.players[h.hitter] ? h.hitter : 1;
    const p = this.players[slot];
    p.swing = {
      t: P.sweet,
      kind: h.kind || 'power',
      hit: true,
      style: h.style || (h.y > 1.9 ? 'over' : 'under'),
      serve: !!h.serve,
      shot: h.shot || null,
      airborne: !p.onGround || h.shot === 'jumpSmash',
    };
    Object.assign(s, { x: h.x, y: h.y, z: h.z, vx: h.vx, vy: h.vy, vz: h.vz, active: true, landed: false, net: false, tick: 0, lastHitter: slot, serve: !!h.serve, shot: h.shot, seq: h.seq });
    s.serveTarget = h.serve ? this.courts?.targetSign ?? null : null;
    this.trail = [];
    // The server only relays strokes of a live rally, so a landing we predicted meanwhile did not happen.
    if (this.phase === 'serve' || this.phase === 'dead') this.phase = 'rally';
    this.landWait = 0;
    this.catchUp = null;
    this.rallyHits++;
    this.predictLanding();
    const maxForward = h.midRally ? 600 : 60;
    const n = Math.max(0, Math.min(maxForward, forwardTicks | 0));
    const path = [s.x, s.y, s.z];
    for (let i = 0; i < n && !s.landed; i++) {
      stepShuttle(s);
      s.tick++;
      path.push(s.x, s.y, s.z);
    }
    if (!h.midRally) {
      // Draw the stroke from the racket and let it catch up, instead of popping up metres away.
      const left = s.predict.ticks - s.tick;
      const dur = Math.min(Math.max(12, n * 2), Math.floor(left * 0.55));
      if (n > 1 && !s.landed && dur > 2) this.catchUp = { path, n, t: 0, dur, view: { ...s, x: h.x, y: h.y, z: h.z } };
      this.afterHit(p, h.shot, h.speed, h.perfect, h);
    }
    if (s.landed) this.onLanded();
  }

  // The shuttle as it should be drawn (same as the real one except while catching up).
  shuttleView() {
    return this.catchUp ? this.catchUp.view : this.shuttle;
  }

  stepCatchUp() {
    const c = this.catchUp;
    const s = this.shuttle;
    if (!c) return;
    c.t++;
    c.path.push(s.x, s.y, s.z);
    if (c.t >= c.dur || s.landed || !s.active) {
      this.catchUp = null;
      return;
    }
    const left = 1 - c.t / c.dur;
    const at = Math.max(0, c.n + c.t - c.n * left * left);
    const i = Math.min(Math.floor(at), c.path.length / 3 - 2);
    const u = at - i;
    const mix = (k) => c.path[i * 3 + k] + (c.path[i * 3 + 3 + k] - c.path[i * 3 + k]) * u;
    Object.assign(c.view, { x: mix(0), y: mix(1), z: mix(2), vx: s.vx, vy: s.vy, vz: s.vz, net: s.net, tick: s.tick });
  }

  // Online: reconcile our own local hit against the server's authoritative velocity/position
  // ONLY when the server actually clamped speed or snapped contact position (comparing launch-to-launch).
  reconcileLocalHit(h, forwardTicks) {
    const s = this.shuttle;
    const prev = this.lastLocalLaunch;
    if (!s.active || s.landed || !prev) return;
    const dv = Math.hypot((h.vx || 0) - prev.vx, (h.vy || 0) - prev.vy, (h.vz || 0) - prev.vz);
    const dp = Math.hypot((h.x || 0) - prev.x, (h.y || 0) - prev.y, (h.z || 0) - prev.z);
    if (dv <= 0.8 && dp <= 0.35) return;
    this.catchUp = null;
    Object.assign(s, { x: h.x, y: h.y, z: h.z, vx: h.vx, vy: h.vy, vz: h.vz, tick: 0, net: false, landed: false });
    this.predictLanding();
    const n = Math.max(0, Math.min(60, forwardTicks | 0));
    for (let i = 0; i < n && !s.landed; i++) {
      stepShuttle(s);
      s.tick++;
    }
    if (s.landed) this.onLanded();
  }

  // Online: remote player's body, sent ~20 times a second while it moves. r.t is the sender's clock
  // in seconds: playing the samples back on that clock hides uneven arrival times.
  setRemote(r, slot = 1) {
    const p = this.players[slot];
    if (!p) return;
    // Nobody moves before the serve; samples arriving now are leftovers of the previous rally.
    if (this.phase !== 'serve') {
      p.tx = r.x;
      p.tz = r.z ?? p.tz;
      this.pushRemoteSample(p, { t: Number.isFinite(r.t) ? r.t : this.time, x: r.x, y: Math.max(0, r.y || 0), z: p.tz });
    }
    p.energy = r.st ?? p.energy;
    p.breath = r.br ?? p.breath;
    if (r.sw != null && !p.swing) p.swing = { t: r.sw, kind: r.k || 'power', hit: true, style: r.sv === 'u' ? 'under' : 'over' };
  }

  pushRemoteSample(p, smp) {
    const n = (p.net ||= { buf: [], off: null, jit: 0, play: null });
    const buf = n.buf;
    let last = buf[buf.length - 1];
    const late = this.time - smp.t;
    // First sample, or the sender's clock restarted (page reload).
    if (n.off == null || Math.abs(late - n.off) > 3) {
      Object.assign(n, { off: late, jit: 0, play: null });
      buf.length = 0;
      last = undefined;
    }
    if (last && smp.t <= last.t) return;
    n.off = late < n.off ? late : n.off + (late - n.off) * 0.01;
    n.jit = Math.max(late - n.off, n.jit * 0.97);
    // Players standing still send almost nothing: hold the old spot until just before the new sample.
    const prev = buf[buf.length - 2];
    if (last && smp.t - last.t > 0.12 && prev && prev.x === last.x && prev.y === last.y && prev.z === last.z) buf.push({ ...last, t: smp.t - 0.05 });
    buf.push(smp);
    if (buf.length > 24) buf.splice(0, buf.length - 24);
  }

  // Where the remote body was at its own time t, continuing its last movement for a moment if data is late.
  sampleRemote(buf, t) {
    const last = buf[buf.length - 1];
    if (t >= last.t) {
      const prev = buf[buf.length - 2];
      const gap = prev ? last.t - prev.t : 0;
      if (gap <= 0 || gap > 0.2) return last;
      const k = Math.min(t - last.t, 0.08) / gap;
      return { x: last.x + (last.x - prev.x) * k, y: Math.max(0, last.y + (last.y - prev.y) * k), z: last.z + (last.z - prev.z) * k };
    }
    let i = buf.length - 1;
    while (i > 0 && buf[i - 1].t > t) i--;
    if (i === 0) return buf[0];
    const a = buf[i - 1];
    const b = buf[i];
    const u = (t - a.t) / (b.t - a.t);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
  }

  // Online: the server judged the rally. pt is already in local team/slot order.
  applyServerPoint(pt) {
    if (this.landWait > 0) this.announceLanding();
    this.score.points = pt.points;
    this.score.games = pt.games;
    this.score.history = pt.history || this.score.history;
    this.score.server = pt.winner;
    if (Array.isArray(pt.courtSide) && pt.courtSide.length === 4) {
      this.score.courtSide = [...pt.courtSide];
    }
    syncServeSlots(this.score);
    const st = this.score.streak;
    this.score.streak = st.who === pt.winner ? { who: pt.winner, n: st.n + 1 } : { who: pt.winner, n: 1 };
    if (pt.matchWon) {
      this.score.over = true;
      this.score.winner = pt.winner;
    }
    this.finishPoint({ ...pt, fromServer: true });
  }

  snapshotForNet(slot = 0) {
    const p = this.players[slot] || this.players[0];
    return { slot: p.idx, x: p.x, y: p.y, z: p.z, st: Math.round(p.energy), br: Math.round(p.breath), sw: p.swing ? p.swing.t : null, k: p.swing ? p.swing.kind : null, sv: p.swing?.style === 'under' ? 'u' : 'o' };
  }

  status(i) {
    return pointStatus(this.score, i);
  }

  // ------------------------------------------------------------ simulation

  tick() {
    this.time += DT;
    this.phaseT += DT;

    if (this.phase === 'countdown') {
      const left = 3 - Math.floor(this.phaseT);
      if (left !== this.countdown) {
        this.countdown = left;
        if (left > 0) this.onEvent('countdown', { n: left });
      }
      if (this.phaseT >= 3) {
        this.onEvent('play', {});
        if (this.mode === 'local') this.startServe(this.score.server);
        else this.phase = 'waiting';
      }
    }

    const movable = this.phase === 'rally' || this.phase === 'dead' || this.phase === 'point' || this.phase === 'waiting';
    for (const p of this.players) {
      if (this.mode === 'online' && !this.localSlots.has(p.idx)) this.updatePuppet(p);
      else this.updatePlayer(p, this.inputs[p.idx], movable);
    }

    // Soft personal-space separation between doubles teammates so they never overlap into one mesh
    if (this.isDoubles && movable) {
      for (const [aIdx, bIdx] of [[0, 2], [1, 3]]) {
        const a = this.players[aIdx];
        const b = this.players[bIdx];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minSep = 0.82;
        if (dist > 1e-4 && dist < minSep) {
          const push = (minSep - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          if (this.localSlots.has(aIdx)) {
            a.x -= nx * push * 0.45;
            a.z -= nz * push * 0.45;
            this.clamp(a);
          }
          if (this.localSlots.has(bIdx)) {
            b.x += nx * push * 0.55;
            b.z += nz * push * 0.55;
            this.clamp(b);
          }
        }
      }
    }

    const s = this.shuttle;
    if (this.phase === 'serve') {
      const srv = this.players[this.score.serverSlot] || this.players[this.score.server];
      const hp = this.serveHandPos[srv.idx];
      if (hp) {
        s.x = hp.x;
        s.y = hp.y;
        s.z = hp.z;
      } else {
        s.x = srv.x + srv.dir * 0.485;
        s.y = 0.966;
        s.z = srv.z + rightSign(srv.idx) * 0.04;
      }
    }

    if (s.active && !s.landed) {
      stepShuttle(s);
      s.tick++;
      this.stepCatchUp();
      const v = this.shuttleView();
      this.trail.push(v.x, v.y, v.z);
      if (this.trail.length > 66) this.trail.splice(0, 3);
      if (s.landed) this.onLanded();
    }

    if (this.phase === 'rally' && s.active && !s.landed && !s.net) {
      for (const p of this.players) {
        if (this.mode === 'online' && !this.localSlots.has(p.idx)) continue;
        this.tryContact(p);
      }
    }

    if (this.landWait > 0) {
      this.landWait -= DT;
      if (this.landWait <= 0) this.announceLanding();
    }
    if (this.judgeTimer > 0) {
      this.judgeTimer -= DT;
      if (this.judgeTimer <= 0) this.judgeLocal();
    }
    if (this.nextTimer > 0) {
      this.nextTimer -= DT;
      if (this.nextTimer <= 0) this.afterPointPause();
    }

    this.recordFrame();
  }

  updatePlayer(p, inp, movable) {
    const serveLock = this.phase === 'serve' || this.phase === 'countdown';
    let mx = 0;
    let mz = 0;
    if (movable && !serveLock) {
      mx = inp.mx;
      mz = inp.mz;
      const m = Math.hypot(mx, mz);
      if (m > 1) {
        mx /= m;
        mz /= m;
      }
    }
    // Short tap-to-aim buffer: tapping A/D (or W/S) and releasing arms that direction for P.aimBuffer
    // seconds so players can aim a drop/clear without holding the movement key and drifting off the shuttle.
    if (Math.abs(inp.mz) > 0.3) {
      p.aimLat = inp.mz;
      p.aimLatT = P.aimBuffer;
    } else if (p.aimLatT > 0) {
      p.aimLatT = Math.max(0, p.aimLatT - DT);
      if (p.aimLatT === 0) p.aimLat = 0;
    }
    if (Math.abs(inp.mx) > 0.3) {
      p.aimFwd = inp.mx;
      p.aimFwdT = P.aimBuffer;
    } else if (p.aimFwdT > 0) {
      p.aimFwdT = Math.max(0, p.aimFwdT - DT);
      if (p.aimFwdT === 0) p.aimFwd = 0;
    }

    let top = P.speed * this.moveMul(p) * (p.speedMul || 1);
    if (p.swing) top *= 0.42;
    const a = P.accel * (p.onGround ? 1 : P.airControl) * DT;
    const dvx = mx * top - p.vx;
    const dvz = mz * top - p.vz;
    const dv = Math.hypot(dvx, dvz);
    if (dv <= a) {
      p.vx += dvx;
      p.vz += dvz;
    } else {
      p.vx += (dvx / dv) * a;
      p.vz += (dvz / dv) * a;
    }

    if (inp.jump && p.onGround && movable && !serveLock && p.energy > 4) {
      p.vy = P.jumpV * (p.breath < 15 || p.energy < 15 ? 0.85 : 1);
      p.onGround = false;
      this.drain(p, STAMINA.energyJump, STAMINA.breathJump);
    }
    inp.jump = false;

    if (!p.onGround) {
      p.vy -= P.gravity * DT;
      p.y += p.vy * DT;
      if (p.y <= 0) {
        p.y = 0;
        p.vy = 0;
        p.onGround = true;
      }
    }
    p.x += p.vx * DT;
    p.z += p.vz * DT;
    this.clamp(p);

    const sp = Math.hypot(p.vx, p.vz);
    if (this.phase === 'rally') {
      const run = Math.min(1, sp / P.speed);
      this.drain(p, STAMINA.energyRun * run * DT, STAMINA.breathRun * run * DT);
      if (sp < 0.4 && p.onGround) p.breath = Math.min(100, p.breath + STAMINA.breathIdleRegen * DT);
    } else if (this.phase === 'point' || this.phase === 'serve') {
      p.energy = Math.min(100, p.energy + STAMINA.energyPointRegen * DT);
    }
    if (sp > 0.3 && p.onGround) p.run += sp * DT * 2.4;

    // swings. smash = a power swing that always plays the attacking shot (in the air: jump smash).
    const attack = inp.smash;
    const wantsPower = inp.power || attack;
    const wantsSoft = inp.soft;
    inp.power = false;
    inp.soft = false;
    inp.smash = false;
    if (p.cd > 0) p.cd -= DT;
    if (p.swing) {
      p.swing.t += DT;
      if (p.swing.t >= P.swingTime) {
        p.swing = null;
        p.cd = P.cooldown;
      }
    } else if ((wantsPower || wantsSoft) && p.cd <= 0) {
      const kind = wantsPower ? 'power' : 'soft';
      if (this.phase === 'serve' && this.score.serverSlot === p.idx) {
        p.swing = { t: P.sweet, kind, hit: true, style: 'under', serve: true };
        this.doServe(p, kind, inp);
      } else if (this.phase !== 'serve' && this.phase !== 'countdown') {
        const s = this.shuttle;
        // Dedicated Smash key seamlessly initiates an athletic Jump Smash when shuttle is overhead
        if (
          attack &&
          kind === 'power' &&
          p.onGround &&
          movable &&
          p.energy > 6 &&
          s.active &&
          s.y >= 1.92 &&
          s.x * p.side > -0.4 &&
          Math.hypot(s.x - p.x, s.z - p.z) < 2.5
        ) {
          p.vy = P.jumpV * (p.breath < 15 || p.energy < 15 ? 0.85 : 0.96);
          p.onGround = false;
          this.drain(p, STAMINA.energyJump * 0.7, STAMINA.breathJump * 0.7);
        }
        const fwd = Math.abs(inp.mx) > 0.3 ? inp.mx : (p.aimFwdT > 0 ? p.aimFwd : 0);
        const predMod = attack ? 1 : Math.abs(fwd) > 0.3 ? Math.sign(fwd) * p.dir : 0;
        const predShot = chooseShot({
          kind,
          mod: predMod,
          contactY: s.active ? s.y : p.y + 1.4,
          contactX: s.active ? s.x : p.x,
          airborne: !p.onGround,
          serve: false,
        });
        const style = s.active && s.y > p.y + 1.75 ? 'over' : 'under';
        p.swing = {
          t: 0,
          kind,
          hit: false,
          style,
          attack: !!attack && kind === 'power',
          shot: predShot,
          airborne: !p.onGround,
        };
        this.onEvent('swing', { player: p.idx });
      }
    }
    if (p.celebrate > 0) p.celebrate -= DT;
    if (p.slump > 0) p.slump -= DT;
  }

  updatePuppet(p) {
    const n = p.net;
    let to = { x: p.tx, y: 0, z: p.tz };
    if (n?.buf.length) {
      const want = this.time - n.off - Math.min(0.16, 0.055 + n.jit);
      const gap = n.play == null ? Infinity : want - n.play - DT;
      if (Math.abs(gap) > 0.4) n.play = want;
      else n.play += DT + Math.max(-DT * 0.5, Math.min(DT * 0.5, gap * 0.05));
      to = this.sampleRemote(n.buf, n.play);
    }
    const k = Math.min(1, DT * 40);
    const x0 = p.x;
    const y0 = p.y;
    const z0 = p.z;
    p.x += (to.x - p.x) * k;
    p.y += (to.y - p.y) * k;
    p.z += (to.z - p.z) * k;
    if (to.y <= 0.001 && p.y < 0.02) p.y = 0;
    this.clamp(p);
    p.onGround = p.y <= 0.001;
    p.vx = (p.x - x0) / DT;
    p.vy = (p.y - y0) / DT;
    p.vz = (p.z - z0) / DT;
    const sp = Math.hypot(p.vx, p.vz);
    if (sp > 0.3 && p.onGround) p.run += sp * DT * 2.4;
    if (p.swing) {
      p.swing.t += DT;
      if (p.swing.t >= P.swingTime) p.swing = null;
    }
    if (p.celebrate > 0) p.celebrate -= DT;
    if (p.slump > 0) p.slump -= DT;
  }

  clamp(p) {
    const lo = p.side < 0 ? -P.maxX : P.minX;
    const hi = p.side < 0 ? -P.minX : P.maxX;
    if (p.x < lo) {
      p.x = lo;
      p.vx = 0;
    }
    if (p.x > hi) {
      p.x = hi;
      p.vx = 0;
    }
    if (Math.abs(p.z) > P.maxZ) {
      p.z = Math.sign(p.z) * P.maxZ;
      p.vz = 0;
    }
  }

  // Lateral aim from the held direction or recent tap buffer: tap/push left/right to go down a line, else middle.
  aimFor(p, inp, s) {
    if (inp.aimZ != null) return inp.aimZ;
    const lat = Math.abs(inp.mz) > 0.3 ? inp.mz : (p.aimLatT > 0 ? p.aimLat : 0); // world +z; the bot always passes aimZ itself
    const sideTarget = this.isDoubles ? AIM_SIDE_DOUBLES : AIM_SIDE;
    if (Math.abs(lat) > 0.3) return Math.sign(lat) * sideTarget * (0.8 + 0.2 * Math.min(1, Math.abs(lat)));
    return (this.rng() * 2 - 1) * (this.isDoubles ? 1.7 : 1.3) + s.z * 0.15;
  }

  tryContact(p) {
    const sw = p.swing;
    const s = this.shuttle;
    if (!sw || sw.hit) return;
    if (sw.t < P.windowStart || sw.t > P.windowEnd) return;
    if (s.lastHitter != null && teamOf(s.lastHitter) === p.team) return;
    // BWF doubles rule: only the designated diagonal receiver may return the serve
    if (this.isDoubles && s.serve && p.idx !== this.score.receiverSlot) return;
    if (s.x * p.side <= 0) return;
    if (!inReachZone(p.x, p.y, p.z, p.dir, s.x, s.y, s.z)) return;
    sw.hit = true;
    let quality = Math.max(0.05, Math.min(1, 1 - Math.abs(sw.t - P.sweet) / 0.17));
    // Off balance: hitting at full sprint costs control, but a brief directional aim-tap (<25% speed) does not.
    const runRatio = Math.max(0, (Math.hypot(p.vx, p.vz) / P.speed - 0.25) / 0.75);
    quality *= 1 - 0.36 * Math.min(1, runRatio);
    const horiz = Math.hypot(s.x - p.x, s.z - p.z);
    if (horiz > 1.0 && s.y < p.y + 1.3) quality *= 0.8;
    quality = Math.min(1, quality * this.controlMul(p) + (p.gear?.control || 0) / 100);
    const inp = this.inputs[p.idx];
    const fwd = Math.abs(inp.mx) > 0.3 ? inp.mx : (p.aimFwdT > 0 ? p.aimFwd : 0);
    const mod = sw.attack ? 1 : Math.abs(fwd) > 0.3 ? Math.sign(fwd) * p.dir : 0;
    const prevTick = s.tick;
    const shot = chooseShot({ kind: sw.kind, mod, contactY: s.y, contactX: s.x, airborne: !p.onGround, serve: false });
    sw.shot = shot;
    sw.airborne = !p.onGround || shot === 'jumpSmash';
    const big = shot === 'smash' || shot === 'jumpSmash';
    const plan = planShot({ shot, x: s.x, y: s.y, z: s.z, dir: p.dir, mod, quality, powerMul: this.powerMul(p), rng: this.rng, aimD: inp.aimD, aimZ: this.aimFor(p, inp, s), doubles: this.isDoubles });
    // Consume buffered aim so a single tap only shapes this stroke.
    p.aimLat = 0;
    p.aimLatT = 0;
    p.aimFwd = 0;
    p.aimFwdT = 0;
    this.launch(p, plan, false);
    this.drain(p, STAMINA.energyHit + (big ? STAMINA.energySmash : 0), big ? STAMINA.breathSmash : STAMINA.breathHit);
    if (this.mode === 'online' && this.localSlots.has(p.idx)) {
      this.onLocalHit({ slot: p.idx, tick: prevTick, x: s.x, y: s.y, z: s.z, vx: plan.vx, vy: plan.vy, vz: plan.vz, shot, kind: sw.kind, style: sw.style, speed: plan.speed, perfect: plan.perfect, serve: false });
    }
  }

  doServe(p, kind, inp) {
    const s = this.shuttle;
    const c = this.courts;
    const hp = this.serveHandPos[p.idx];
    if (hp) {
      s.x = hp.x;
      s.y = Math.max(0.45, Math.min(1.55, hp.y));
      s.z = hp.z;
    } else {
      s.x = p.x + p.dir * 0.485;
      s.y = 0.966;
      s.z = p.z + rightSign(p.idx) * 0.04;
    }
    const shot = kind === 'soft' ? 'serveShort' : 'serveHigh';
    // Serve into the diagonal court with reliable margins (serving is a fundamental skill)
    const minBoxZ = 0.52;
    const maxBoxZ = this.isDoubles ? 2.42 : 2.02;
    let aimZ = inp.aimZ;
    if (aimZ == null) {
      const latRaw = Math.abs(inp.mz) > 0.3 ? inp.mz : (p.aimLatT > 0 ? p.aimLat : 0);
      const lat = latRaw * c.targetSign;
      const mag = lat > 0.3 ? maxBoxZ : lat < -0.3 ? minBoxZ : 0.85 + this.rng() * (this.isDoubles ? 1.25 : 0.95);
      aimZ = c.targetSign * mag;
    } else {
      const clampedMag = Math.max(minBoxZ, Math.min(maxBoxZ, Math.abs(aimZ)));
      aimZ = c.targetSign * clampedMag;
    }
    p.aimLat = 0;
    p.aimLatT = 0;
    p.aimFwd = 0;
    p.aimFwdT = 0;
    // Basic serve reliability: high precision quality + safety verification against net/short/long faults
    let plan = planShot({ shot, x: s.x, y: s.y, z: s.z, dir: p.dir, mod: 0, quality: 0.96, powerMul: this.powerMul(p), rng: this.rng, aimD: inp.aimD, aimZ, doubles: this.isDoubles });
    const sim = simulateFlight(s.x, s.y, s.z, plan.vx, plan.vy, plan.vz);
    const check = judgeLanding(sim.x, sim.z, sim.net, p.idx, c.targetSign, this.matchType);
    // Only allow a rare accidental serve fault (~2.5%) when exhausted; otherwise guarantee a clean legal serve!
    const allowRareFault = p.energy < 25 && this.rng() < 0.025;
    if (check.winner !== p.team && !allowRareFault) {
      const safeD = shot === 'serveShort' ? (this.isDoubles ? 2.6 : 2.72) : (this.isDoubles ? 5.15 : 5.85);
      const safeZ = c.targetSign * Math.max(0.68, Math.min(this.isDoubles ? 2.18 : 1.82, Math.abs(aimZ)));
      plan = planShot({ shot, x: s.x, y: Math.max(0.95, s.y), z: s.z, dir: p.dir, mod: 0, quality: 1.0, powerMul: 1.0, rng: () => 0.5, aimD: safeD, aimZ: safeZ, doubles: this.isDoubles });
    }
    this.phase = 'rally';
    this.launch(p, plan, true);
    if (this.mode === 'online' && this.localSlots.has(p.idx)) {
      this.onLocalHit({ slot: p.idx, tick: 0, x: s.x, y: s.y, z: s.z, vx: plan.vx, vy: plan.vy, vz: plan.vz, shot, kind, style: 'under', speed: plan.speed, perfect: false, serve: true });
    }
  }

  launch(p, plan, serve) {
    const s = this.shuttle;
    const v = Math.hypot(plan.vx, plan.vy, plan.vz);
    if (v > MAX_LAUNCH) {
      const k = MAX_LAUNCH / v;
      plan.vx *= k;
      plan.vy *= k;
      plan.vz *= k;
      plan.speed = MAX_LAUNCH;
    }
    s.vx = plan.vx;
    s.vy = plan.vy;
    s.vz = plan.vz;
    this.catchUp = null;
    this.landWait = 0;
    this.lastLocalLaunch = { x: s.x, y: s.y, z: s.z, vx: plan.vx, vy: plan.vy, vz: plan.vz };
    s.active = true;
    s.landed = false;
    s.net = false;
    s.tick = 0;
    s.lastHitter = p.idx;
    s.serve = serve;
    s.serveTarget = serve ? this.courts.targetSign : null;
    s.shot = plan.shot;
    s.seq++;
    this.trail = [];
    this.rallyHits++;
    this.predictLanding();
    this.afterHit(p, plan.shot, plan.speed, plan.perfect);
  }

  // at: where the racket met the shuttle, when the shuttle itself has already moved on.
  afterHit(p, shot, speed, perfect, at = this.shuttle) {
    const st = this.stats[p.idx];
    const kmh = Math.round((speed || 0) * 3.6 * 1.85);
    if (shot === 'smash' || shot === 'jumpSmash') {
      st.smashes++;
      st.maxSmash = Math.max(st.maxSmash, kmh);
    }
    if (perfect) st.perfects++;
    this.lastHit = { player: p.idx, shot, kmh };
    this.onEvent('hit', { player: p.idx, shot, kmh, perfect, rally: this.rallyHits, x: at.x, y: at.y, z: at.z });
  }

  predictLanding() {
    const s = this.shuttle;
    const f = simulateFlight(s.x, s.y, s.z, s.vx, s.vy, s.vz);
    s.predict = { x: f.x, z: f.z, net: f.net, ticks: f.ticks };
  }

  onLanded() {
    const s = this.shuttle;
    // Online, a remote receiver may have played it just before the floor: give that stroke time to arrive.
    if (this.mode === 'online' && this.phase === 'rally' && !s.net && s.lastHitter != null && this.netDelay > 0) {
      const receivers = this.players.filter((p) => p.team !== teamOf(s.lastHitter));
      if (receivers.some((p) => !this.localSlots.has(p.idx))) {
        this.landWait = Math.min(0.45, this.netDelay);
        return;
      }
    }
    this.announceLanding();
  }

  announceLanding() {
    const s = this.shuttle;
    this.landWait = 0;
    if (this.phase === 'rally') this.phase = 'dead';
    this.onEvent('land', { x: s.x, z: s.z, net: s.net });
    if (this.mode === 'local' && this.judgeTimer <= 0 && this.nextTimer <= 0) this.judgeTimer = 0.32;
  }

  judgeLocal() {
    const s = this.shuttle;
    const j = judgeLanding(s.x, s.z, s.net, s.lastHitter, s.serve ? s.serveTarget : null, this.matchType);
    const res = addPoint(this.score, j.winner);
    this.finishPoint({
      winner: j.winner,
      reason: j.reason,
      landX: s.x,
      landZ: s.z,
      margin: j.margin,
      line: j.line,
      hitter: s.lastHitter,
      points: [...this.score.points],
      games: [...this.score.games],
      history: this.score.history,
      courtSide: [...this.score.courtSide],
      gameWon: res.gameWon,
      matchWon: res.matchWon,
      interval: res.interval,
    });
  }

  finishPoint(pt) {
    const s = this.shuttle;
    this.catchUp = null;
    s.active = false;
    s.landed = true;
    const hitter = pt.hitter ?? s.lastHitter;
    if (hitter != null && this.stats[hitter]) {
      if (pt.reason === 'in') this.stats[hitter].winners++;
      else this.stats[hitter].errors++;
    }
    this.stats[pt.winner].points++;
    if (this.isDoubles && this.stats[pt.winner + 2]) this.stats[pt.winner + 2].points++;
    this.longestRally = Math.max(this.longestRally, this.rallyHits);
    for (const p of this.players) {
      if (p.team === pt.winner) p.celebrate = 1.4;
      else p.slump = 1.4;
    }
    this.phase = 'point';
    this.phaseT = 0;
    if (pt.gameWon && !pt.matchWon) for (const p of this.players) p.energy = Math.min(100, p.energy + STAMINA.energyGameRegen);

    const closeCall = pt.margin != null && Math.abs(pt.margin) < 0.16 && pt.reason !== 'net';
    const bigShot = pt.reason === 'in' && (s.shot === 'jumpSmash' || s.shot === 'smash' || s.shot === 'slice');
    const wantsReplay = closeCall || bigShot || this.rallyHits >= 12;
    if (wantsReplay && this.frames.length > 40) {
      this.replay = { frames: this.frames.slice(), pos: 0, speed: 0.34, reason: closeCall ? 'hawkeye' : 'highlight', land: { x: pt.landX ?? s.x, z: pt.landZ ?? s.z }, line: pt.line, margin: pt.margin, verdict: pt.reason };
      this.keepHighlight(this.replay, { closeCall, bigShot, shot: s.shot, winner: pt.winner });
    }

    const status = this.score.over ? null : [pointStatus(this.score, 0), pointStatus(this.score, 1)];
    this.onEvent('point', {
      ...pt,
      shot: s.shot,
      rally: this.rallyHits,
      closeCall,
      replay: !!this.replay,
      status,
      streak: { ...this.score.streak },
      server: this.score.server,
    });

    if (this.mode === 'local') {
      let pause = 2.0 + (this.replay ? REPLAY_EXTRA : 0);
      if (pt.gameWon && !pt.matchWon) pause += 2.2;
      if (pt.interval) pause += 2.4;
      if (pt.matchWon) pause = 1.6 + (this.replay ? REPLAY_EXTRA : 0);
      this.nextTimer = pause;
    }
  }

  // Rank this replay for the end-of-match reel; keep the best five.
  keepHighlight(replay, { closeCall, bigShot, shot, winner }) {
    const kmh = this.lastHit?.kmh || 0;
    let caption;
    let prio;
    if (bigShot && shot === 'jumpSmash') {
      caption = `JUMP SMASH ${kmh} km/h`;
      prio = 50 + kmh / 10;
    } else if (bigShot && shot === 'smash') {
      caption = `CÚ ĐẬP ${kmh} km/h`;
      prio = 30 + kmh / 10;
    } else if (closeCall) {
      caption = `HAWK-EYE · ${replay.verdict === 'in' ? 'TRONG' : 'NGOÀI'} ${Math.round(Math.abs(replay.margin || 0) * 100)} cm`;
      prio = 45;
    } else if (bigShot) {
      caption = 'TẠT CẦU ĂN ĐIỂM';
      prio = 25;
    } else {
      caption = `RALLY ${this.rallyHits} LẦN CHẠM`;
      prio = 20 + Math.min(this.rallyHits, 30) * 1.2; // long rallies matter, but not over a big smash
    }
    replay.caption = caption;
    this.highlights.push({ ...replay, caption, prio, winner, seq: this.highlights.length });
    if (this.highlights.length > 5) {
      let low = 0;
      this.highlights.forEach((h, i) => {
        if (h.prio < this.highlights[low].prio) low = i;
      });
      this.highlights.splice(low, 1);
    }
  }

  // End-of-match reel: play the kept highlights in match order. Emits 'reelEnd' when done or skipped.
  playReel() {
    if (!this.highlights.length) return false;
    this.reel = { clips: [...this.highlights].sort((a, b) => a.seq - b.seq), i: -1 };
    this.nextReelClip();
    return true;
  }

  nextReelClip() {
    const r = this.reel;
    r.i++;
    if (r.i >= r.clips.length) {
      this.reel = null;
      this.replay = null;
      this.onEvent('reelEnd', {});
      return;
    }
    // a bit faster than in-match replays: the reel stays short (about 2.5 s a clip)
    this.replay = { ...r.clips[r.i], pos: 0, speed: 0.5, reelIndex: r.i, reelCount: r.clips.length };
  }

  // Skip the replay on screen (S key / button). In the reel this skips the whole reel.
  skipReplay() {
    if (this.reel) {
      this.reel = null;
      this.replay = null;
      this.onEvent('reelEnd', {});
      return true;
    }
    const r = this.replay;
    if (!r) return false;
    const leftShare = 1 - r.pos / r.frames.length;
    this.replay = null;
    // A replay adds REPLAY_EXTRA s to the pause before the next serve: give back what is left of
    // it, keeping the normal pause for the score call (local play; online the server sets it).
    if (this.mode === 'local' && this.phase === 'point' && this.nextTimer > 0) this.nextTimer = Math.max(0.5, this.nextTimer - REPLAY_EXTRA * leftShare);
    return true;
  }

  afterPointPause() {
    if (this.score.over) {
      this.phase = 'over';
      this.onEvent('over', { winner: this.score.winner, stats: this.stats, longestRally: this.longestRally, score: this.score });
      return;
    }
    this.startServe(this.score.server);
  }

  recordFrame() {
    if (this.replay) return;
    const s = this.shuttleView();
    const snap = (p) => ({
      x: p.x,
      y: p.y,
      z: p.z,
      sw: p.swing ? p.swing.t : null,
      k: p.swing?.kind,
      st: p.swing?.style,
      sh: p.swing?.shot || null,
      run: p.run,
      vx: p.vx,
      vy: p.vy,
      vz: p.vz,
    });
    this.frames.push({
      s: {
        x: s.x,
        y: s.y,
        z: s.z,
        vx: s.vx,
        vy: s.vy,
        vz: s.vz,
        active: s.active || this.phase === 'serve',
        landed: s.landed,
        shot: s.shot,
        seq: s.seq,
        lastHitter: s.lastHitter,
      },
      p: this.players.map(snap),
    });
    if (this.frames.length > REPLAY_TICKS) this.frames.shift();
  }
}
