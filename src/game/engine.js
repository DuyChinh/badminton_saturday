import { DT, stepShuttle, simulateFlight, judgeLanding, createScore, addPoint, pointStatus, serviceCourts, rightSign } from './physics.js';
import { chooseShot, planShot, AIM_SIDE } from './shots.js';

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
  serveX: 2.9,
  baseX: 3.3,
};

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

function makePlayer(idx) {
  const side = idx === 0 ? -1 : 1;
  return {
    idx,
    side,
    dir: -side,
    x: side * P.baseX,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: true,
    swing: null,
    cd: 0,
    stamina: 100,
    run: 0,
    celebrate: 0,
    slump: 0,
    tx: side * P.baseX, // remote puppet target
    tz: 0,
  };
}

function emptyStats() {
  return { smashes: 0, maxSmash: 0, winners: 0, errors: 0, perfects: 0, points: 0 };
}

export class Engine {
  // mode 'local': this engine judges rallies and keeps score (bot matches).
  // mode 'online': player 0 is this browser, player 1 is a network puppet, the server judges.
  constructor({ mode = 'local', format = 'quick', firstServer = 0, onEvent = () => {}, onLocalHit = () => {}, rng = Math.random }) {
    this.mode = mode;
    this.onEvent = onEvent;
    this.onLocalHit = onLocalHit;
    this.rng = rng;
    this.players = [makePlayer(0), makePlayer(1)];
    this.inputs = [newInput(), newInput()];
    this.shuttle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, active: false, landed: false, net: false, tick: 0, lastHitter: null, serve: false, serveTarget: null, shot: null, seq: 0, predict: null };
    this.trail = [];
    this.score = createScore(format, firstServer);
    this.courts = null;
    this.stats = [emptyStats(), emptyStats()];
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
    this.reel = null;
    this.lastHit = null;
    this.judgeTimer = -1;
    this.nextTimer = -1;
    this.paused = false;
  }

  // ------------------------------------------------------------ public API

  update(realDt) {
    if (this.paused) return;
    const dt = Math.min(realDt, 0.1);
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

  startServe(server) {
    this.score.server = server;
    this.courts = serviceCourts(server, this.score.points[server]);
    this.phase = 'serve';
    this.phaseT = 0;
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
    for (const p of this.players) {
      const serving = p.idx === server;
      p.x = p.side * (serving ? P.serveX : P.serveX + 0.3);
      p.z = (serving ? this.courts.standSign : this.courts.targetSign) * (serving ? 0.55 : 0.9);
      p.tx = p.x;
      p.tz = p.z;
      p.y = 0;
      p.vx = 0;
      p.vz = 0;
      p.vy = 0;
      p.onGround = true;
      p.swing = null;
      p.celebrate = 0;
      p.slump = 0;
    }
    this.onEvent('serve', { server, courts: this.courts });
  }

  // Online: the opponent's stroke as relayed by the server, already in local coordinates.
  applyRemoteHit(h, forwardTicks) {
    const s = this.shuttle;
    const p = this.players[1];
    p.swing = { t: P.sweet, kind: h.kind || 'power', hit: true, style: h.style || (h.y > 1.9 ? 'over' : 'under') };
    Object.assign(s, { x: h.x, y: h.y, z: h.z, vx: h.vx, vy: h.vy, vz: h.vz, active: true, landed: false, net: false, tick: 0, lastHitter: 1, serve: !!h.serve, shot: h.shot, seq: h.seq });
    s.serveTarget = h.serve ? this.courts?.targetSign ?? null : null;
    this.trail = [];
    if (this.phase === 'serve') this.phase = 'rally';
    this.rallyHits++;
    this.predictLanding();
    const n = Math.max(0, Math.min(60, forwardTicks | 0));
    for (let i = 0; i < n && !s.landed; i++) {
      stepShuttle(s);
      s.tick++;
    }
    this.afterHit(p, h.shot, h.speed, h.perfect);
    if (s.landed) this.onLanded();
  }

  // Online: remote player's body, sent ~20 times a second.
  setRemote(r) {
    const p = this.players[1];
    p.tx = r.x;
    p.tz = r.z ?? p.tz;
    p.y = r.y;
    p.onGround = r.y <= 0.001;
    p.stamina = r.st ?? p.stamina;
    if (r.sw != null && !p.swing) p.swing = { t: r.sw, kind: r.k || 'power', hit: true, style: r.sv === 'u' ? 'under' : 'over' };
  }

  // Online: the server judged the rally. pt is already in local player order.
  applyServerPoint(pt) {
    this.score.points = pt.points;
    this.score.games = pt.games;
    this.score.history = pt.history || this.score.history;
    this.score.server = pt.winner;
    const st = this.score.streak;
    this.score.streak = st.who === pt.winner ? { who: pt.winner, n: st.n + 1 } : { who: pt.winner, n: 1 };
    if (pt.matchWon) {
      this.score.over = true;
      this.score.winner = pt.winner;
    }
    this.finishPoint({ ...pt, fromServer: true });
  }

  snapshotForNet() {
    const p = this.players[0];
    return { x: p.x, y: p.y, z: p.z, st: Math.round(p.stamina), sw: p.swing ? p.swing.t : null, k: p.swing ? p.swing.kind : null, sv: p.swing?.style === 'under' ? 'u' : 'o' };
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
      if (this.mode === 'online' && p.idx === 1) this.updatePuppet(p);
      else this.updatePlayer(p, this.inputs[p.idx], movable);
    }

    const s = this.shuttle;
    if (this.phase === 'serve') {
      const srv = this.players[this.score.server];
      s.x = srv.x + srv.dir * 0.42;
      s.y = 0.95;
      s.z = srv.z + rightSign(srv.idx) * 0.18;
    }

    if (s.active && !s.landed) {
      stepShuttle(s);
      s.tick++;
      this.trail.push(s.x, s.y, s.z);
      if (this.trail.length > 66) this.trail.splice(0, 3);
      if (s.landed) this.onLanded();
    }

    if (this.phase === 'rally' && s.active && !s.landed && !s.net) {
      for (const p of this.players) {
        if (this.mode === 'online' && p.idx === 1) continue;
        this.tryContact(p);
      }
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
    const tired = p.stamina < 22 ? 0.84 : 1;
    let top = P.speed * tired * (p.speedMul || 1);
    if (p.swing) top *= 0.72;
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

    if (inp.jump && p.onGround && movable && !serveLock && p.stamina > 6) {
      p.vy = P.jumpV * (p.stamina < 22 ? 0.82 : 1);
      p.onGround = false;
      p.stamina -= 9;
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
    const regen = sp < 0.4 && p.onGround ? 18 : 9;
    p.stamina = Math.min(100, p.stamina + regen * DT);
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
      if (this.phase === 'serve' && this.score.server === p.idx) {
        p.swing = { t: P.sweet, kind, hit: true, style: 'under' };
        this.doServe(p, kind, inp);
      } else if (this.phase !== 'serve' && this.phase !== 'countdown') {
        const s = this.shuttle;
        const style = s.active && s.y > p.y + 1.75 ? 'over' : 'under';
        p.swing = { t: 0, kind, hit: false, style, attack: !!attack && kind === 'power' };
        this.onEvent('swing', { player: p.idx });
      }
    }
    if (p.celebrate > 0) p.celebrate -= DT;
    if (p.slump > 0) p.slump -= DT;
  }

  updatePuppet(p) {
    const k = Math.min(1, DT * 14);
    const nx = p.x + (p.tx - p.x) * k;
    const nz = p.z + (p.tz - p.z) * k;
    p.vx = (nx - p.x) / DT;
    p.vz = (nz - p.z) / DT;
    p.x = nx;
    p.z = nz;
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

  // Lateral aim from the held direction: push left/right to go down a line, else a loose middle.
  aimFor(p, inp, s) {
    if (inp.aimZ != null) return inp.aimZ;
    const lat = inp.mz; // world +z; the bot always passes aimZ itself
    if (Math.abs(lat) > 0.3) return Math.sign(lat) * AIM_SIDE * (0.8 + 0.2 * Math.min(1, Math.abs(lat)));
    return (this.rng() * 2 - 1) * 1.3 + s.z * 0.15;
  }

  tryContact(p) {
    const sw = p.swing;
    const s = this.shuttle;
    if (!sw || sw.hit) return;
    if (sw.t < P.windowStart || sw.t > P.windowEnd) return;
    if (s.lastHitter === p.idx) return;
    if (s.x * p.side <= 0) return;
    if (!inReachZone(p.x, p.y, p.z, p.dir, s.x, s.y, s.z)) return;
    sw.hit = true;
    let quality = Math.max(0.05, Math.min(1, 1 - Math.abs(sw.t - P.sweet) / 0.17));
    // Off balance: hitting on the run or at full stretch costs control.
    quality *= 1 - 0.38 * Math.min(1, Math.hypot(p.vx, p.vz) / P.speed);
    const horiz = Math.hypot(s.x - p.x, s.z - p.z);
    if (horiz > 1.0 && s.y < p.y + 1.3) quality *= 0.8;
    const inp = this.inputs[p.idx];
    const mod = sw.attack ? 1 : Math.abs(inp.mx) > 0.3 ? Math.sign(inp.mx) * p.dir : 0;
    const prevTick = s.tick;
    const shot = chooseShot({ kind: sw.kind, mod, contactY: s.y, contactX: s.x, airborne: !p.onGround, serve: false });
    if (shot === 'smash' || shot === 'jumpSmash') p.stamina = Math.max(0, p.stamina - 7);
    const plan = planShot({ shot, x: s.x, y: s.y, z: s.z, dir: p.dir, mod, quality, stamina: p.stamina, rng: this.rng, aimD: inp.aimD, aimZ: this.aimFor(p, inp, s) });
    this.launch(p, plan, false);
    if (this.mode === 'online' && p.idx === 0) {
      this.onLocalHit({ tick: prevTick, x: s.x, y: s.y, z: s.z, vx: plan.vx, vy: plan.vy, vz: plan.vz, shot, kind: sw.kind, style: sw.style, speed: plan.speed, perfect: plan.perfect, serve: false });
    }
  }

  doServe(p, kind, inp) {
    const s = this.shuttle;
    const c = this.courts;
    s.x = p.x + p.dir * 0.42;
    s.y = 0.95;
    s.z = p.z + rightSign(p.idx) * 0.18;
    const shot = kind === 'soft' ? 'serveShort' : 'serveHigh';
    // Serve into the diagonal court: toward the sideline or the centre line.
    let aimZ = inp.aimZ;
    if (aimZ == null) {
      const lat = inp.mz * c.targetSign;
      const mag = lat > 0.3 ? 2.0 : lat < -0.3 ? 0.45 : 0.7 + this.rng() * 1.1;
      aimZ = c.targetSign * mag;
    }
    const plan = planShot({ shot, x: s.x, y: s.y, z: s.z, dir: p.dir, mod: 0, quality: 0.8, stamina: p.stamina, rng: this.rng, aimD: inp.aimD, aimZ });
    this.phase = 'rally';
    this.launch(p, plan, true);
    if (this.mode === 'online' && p.idx === 0) {
      this.onLocalHit({ tick: 0, x: s.x, y: s.y, z: s.z, vx: plan.vx, vy: plan.vy, vz: plan.vz, shot, kind, style: 'under', speed: plan.speed, perfect: false, serve: true });
    }
  }

  launch(p, plan, serve) {
    const s = this.shuttle;
    s.vx = plan.vx;
    s.vy = plan.vy;
    s.vz = plan.vz;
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

  afterHit(p, shot, speed, perfect) {
    const st = this.stats[p.idx];
    const kmh = Math.round((speed || 0) * 3.6 * 1.85);
    if (shot === 'smash' || shot === 'jumpSmash') {
      st.smashes++;
      st.maxSmash = Math.max(st.maxSmash, kmh);
    }
    if (perfect) st.perfects++;
    this.lastHit = { player: p.idx, shot, kmh };
    const s = this.shuttle;
    this.onEvent('hit', { player: p.idx, shot, kmh, perfect, rally: this.rallyHits, x: s.x, y: s.y, z: s.z });
  }

  predictLanding() {
    const s = this.shuttle;
    const f = simulateFlight(s.x, s.y, s.z, s.vx, s.vy, s.vz);
    s.predict = { x: f.x, z: f.z, net: f.net, ticks: f.ticks };
  }

  onLanded() {
    const s = this.shuttle;
    if (this.phase === 'rally') this.phase = 'dead';
    this.onEvent('land', { x: s.x, z: s.z, net: s.net });
    if (this.mode === 'local' && this.judgeTimer <= 0 && this.nextTimer <= 0) this.judgeTimer = 0.32;
  }

  judgeLocal() {
    const s = this.shuttle;
    const j = judgeLanding(s.x, s.z, s.net, s.lastHitter, s.serve ? s.serveTarget : null);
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
      gameWon: res.gameWon,
      matchWon: res.matchWon,
      interval: res.interval,
    });
  }

  finishPoint(pt) {
    const s = this.shuttle;
    const hitter = pt.hitter ?? s.lastHitter;
    if (hitter != null) {
      if (pt.reason === 'in') this.stats[hitter].winners++;
      else this.stats[hitter].errors++;
    }
    this.stats[pt.winner].points++;
    this.longestRally = Math.max(this.longestRally, this.rallyHits);
    this.players[pt.winner].celebrate = 1.4;
    this.players[1 - pt.winner].slump = 1.4;
    this.phase = 'point';
    this.phaseT = 0;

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
    const s = this.shuttle;
    const snap = (p) => ({ x: p.x, y: p.y, z: p.z, sw: p.swing ? p.swing.t : null, k: p.swing?.kind, st: p.swing?.style, run: p.run, vx: p.vx, vz: p.vz });
    this.frames.push({
      s: { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, active: s.active || this.phase === 'serve', landed: s.landed },
      p: [snap(this.players[0]), snap(this.players[1])],
    });
    if (this.frames.length > REPLAY_TICKS) this.frames.shift();
  }
}
