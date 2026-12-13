import { DT, stepShuttle, judgeLanding, MAX_FLIGHT_TICKS, SINGLES_Z } from './physics.js';
import { P, inReachZone } from './engine.js';
import { AIM_SIDE } from './shots.js';

// points: rating gained for a win (the server holds the same table and a daily cap).
// bots: short joke names; the match picks one at random (or a club member's name + " bot").
export const BOT_LEVELS = [
  {
    id: 1,
    name: 'Mới cầm vợt',
    points: 2,
    bots: ['Chủ tịch xã bot', 'Bác bảo vệ bot', 'Gà mờ bot'],
    desc: 'Chậm, đánh lỗi liên tục. Dành cho người mới chơi.',
    misread: 0.38,
    react: 0.5,
    speed: 0.62,
    timing: 0.11,
    judge: 99,
    smash: 0.04,
    jump: 0,
    aim: 0.05,
    color: '#A3E635', // never emerald: emerald is always the local player
  },
  {
    id: 2,
    name: 'Tập sự',
    points: 4,
    bots: ['Trưởng thôn bot', 'Anh shipper bot', 'Cô giáo thể dục bot'],
    desc: 'Đánh được vài quả, hay lỗi khi bị dồn.',
    misread: 0.26,
    react: 0.38,
    speed: 0.72,
    timing: 0.08,
    judge: 99,
    smash: 0.15,
    jump: 0,
    aim: 0.15,
    color: '#60A5FA',
  },
  {
    id: 3,
    name: 'Phong trào',
    points: 7,
    bots: ['Tập Cận Bình bot', 'Chú Ba sân phường bot', 'Thánh lốp bot'],
    desc: 'Đánh chắc tay, biết đập khi cầu cao.',
    misread: 0.12,
    react: 0.24,
    speed: 0.88,
    timing: 0.045,
    judge: 0.6,
    smash: 0.45,
    jump: 0.3,
    aim: 0.45,
    color: '#5EEAD4',
  },
  {
    id: 4,
    name: 'Chuyên nghiệp',
    points: 11,
    bots: ['Momota bot', 'Axelsen bot', 'Taufik bot'],
    desc: 'Nhanh, đặt cầu xa người, jump smash.',
    misread: 0.07,
    react: 0.15,
    speed: 0.97,
    timing: 0.028,
    judge: 0.25,
    smash: 0.7,
    jump: 0.6,
    aim: 0.75,
    color: '#FFB45E',
  },
  {
    id: 5,
    name: 'Huyền thoại',
    points: 16,
    bots: ['Lee Chong Wei bot', 'Lindan bot'],
    desc: 'Gần như không mắc lỗi. Ai thắng được là thần.',
    misread: 0.035,
    react: 0.09,
    speed: 1.04,
    timing: 0.015,
    judge: 0.08,
    smash: 0.85,
    jump: 0.85,
    aim: 0.95,
    color: '#FF6B8B',
  },
];
export const MAX_BOT_LEVEL = BOT_LEVELS.length;
export const BOT_DAILY_CAP = 60; // rating points from bot wins per day (server enforces it)

function gauss(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export class Bot {
  constructor(levelId, idx = 1, rng = Math.random) {
    this.level = BOT_LEVELS.find((l) => l.id === levelId) || BOT_LEVELS[0];
    this.idx = idx;
    this.rng = rng;
    this.t = 0;
    this.planSeq = -1;
    this.plan = null;
    this.planAt = 0;
    this.serveAt = null;
  }

  attach(engine) {
    engine.players[this.idx].speedMul = this.level.speed;
  }

  update(engine, dt) {
    this.t += dt;
    const me = engine.players[this.idx];
    const opp = engine.players[1 - this.idx];
    const inp = engine.inputs[this.idx];
    const s = engine.shuttle;
    inp.mx = 0;
    inp.mz = 0;
    const L = this.level;

    if (engine.phase === 'countdown') return;

    if (engine.phase === 'serve') {
      this.plan = null;
      if (engine.score.server !== this.idx) {
        this.serveAt = null;
        return;
      }
      if (this.serveAt == null) this.serveAt = this.t + 0.8 + this.rng() * 0.9;
      if (this.t >= this.serveAt) {
        this.serveAt = null;
        const high = this.rng() < (L.id === 1 ? 0.85 : 0.55);
        const sign = engine.courts.targetSign;
        // Serve wide or at the T; weaker bots just put it in the middle of the box.
        const wide = this.rng() < L.aim ? (this.rng() < 0.5 ? 1.9 : 0.5) : 0.8 + this.rng() * 0.9;
        inp.aimD = null;
        inp.aimZ = sign * wide;
        if (high) inp.power = true;
        else inp.soft = true;
      }
      return;
    }

    const incoming = s.active && !s.landed && s.lastHitter !== this.idx && s.lastHitter != null;
    if (incoming && s.seq !== this.planSeq) {
      this.planSeq = s.seq;
      this.plan = null;
      this.planAt = this.t + L.react * (0.75 + this.rng() * 0.5);
    }
    if (incoming && !this.plan && this.planSeq === s.seq && this.t >= this.planAt) {
      this.plan = this.makePlan(engine, me, opp);
    }

    let tx = me.side * P.baseX;
    let tz = 0;
    const plan = this.plan;
    if (plan && incoming && plan.seq === s.seq && !plan.leave) {
      tx = plan.standX;
      tz = plan.standZ;
      const timeTo = (plan.tick - s.tick) * DT;
      const off = Math.hypot(me.x - plan.standX, me.z - plan.standZ);
      const missed = plan.swung && !inp.power && !inp.soft && !me.swing && (plan.tries || 0) < 2;
      if (missed || (!plan.swung && !plan.replanned && timeTo < 0.3 && off > 0.4)) {
        // Not going to make it, or swung at air: pick a later contact point and go again.
        const again = this.makePlan(engine, me, opp);
        again.replanned = true;
        again.tries = (plan.tries || 0) + (missed ? 1 : 0);
        this.plan = again;
        return;
      }
      if (plan.jump && !plan.jumped && timeTo <= 0.31) {
        inp.jump = true;
        plan.jumped = true;
      }
      if (!plan.swung && timeTo <= P.sweet + plan.err) {
        plan.swung = true;
        inp.aimD = plan.aimD;
        inp.aimZ = plan.aimZ;
        if (plan.kind === 'power') inp.power = true;
        else inp.soft = true;
      }
      // Hold the direction that shapes the stroke during the swing.
      if (plan.swung && me.swing && !me.swing.hit) {
        inp.mx = plan.mod * me.dir;
        return;
      }
    } else if (!incoming && s.active && !s.landed) {
      // Our own shot is in the air: recover toward a base that covers the reply.
      const deep = s.predict && Math.abs(s.predict.x) > 4.5;
      tx = me.side * (deep ? 3.0 : 3.4);
      // Shade toward the side we hit to, as the straight reply is the likeliest.
      tz = s.predict ? Math.max(-0.6, Math.min(0.6, s.predict.z * 0.25)) : 0;
    }

    const dx = tx - me.x;
    const dz = tz - me.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.07) {
      // Full speed when far, ease in over the last half metre so the bot doesn't jitter.
      const k = Math.min(1, d / 0.45) / d;
      inp.mx = dx * k;
      inp.mz = dz * k;
    }
  }

  makePlan(engine, me, opp) {
    const L = this.level;
    const s = engine.shuttle;
    const sim = { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, net: s.net, landed: false };
    const path = [];
    let t = s.tick;
    while (!sim.landed && t < s.tick + MAX_FLIGHT_TICKS) {
      stepShuttle(sim);
      t++;
      path.push({ t, x: sim.x, y: sim.y, z: sim.z });
    }
    // Less time to read the shot means shakier timing.
    const flightLeft = path.length * DT;
    const pressure = 1 + 1.6 * Math.max(0, 0.9 - flightLeft) / 0.9;
    const plan = { seq: s.seq, leave: false, swung: false, jumped: false, err: gauss(this.rng) * L.timing * pressure };

    const verdict = judgeLanding(sim.x, sim.z, sim.net, s.lastHitter, s.serve ? s.serveTarget : null);
    if (verdict.winner === this.idx && (verdict.reason === 'net' || verdict.margin > L.judge)) {
      plan.leave = true;
      return plan;
    }

    const speed = P.speed * L.speed;
    const canJump = this.rng() < L.jump;
    const wantSmash = this.rng() < L.smash;
    // Stand a little to the forehand side of the shuttle so it meets the racket arm.
    const armZ = (me.idx === 0 ? 1 : -1) * 0.3;
    const feasible = [];
    for (const pt of path) {
      if (pt.x * me.side < 0.35) continue;
      const back = pt.y < 1.2 ? 0.28 + Math.min(0.9, (1.2 - pt.y) * 1.1) : 0.28;
      const standX = Math.max(-P.maxX, Math.min(P.maxX, pt.x + me.side * back));
      if (standX * me.side < P.minX) continue;
      const standZ = Math.max(-P.maxZ, Math.min(P.maxZ, pt.z - armZ));
      const tAvail = (pt.t - s.tick) * DT;
      const tRun = Math.hypot(standX - me.x, standZ - me.z) / speed + speed / P.accel + 0.16;
      if (tRun > tAvail) continue;
      const groundOk = pt.y >= 0.2 && pt.y <= 2.55;
      const jumpOk = canJump && pt.y > 2.4 && pt.y <= 3.15 && tAvail > 0.4;
      if (groundOk || jumpOk) feasible.push({ ...pt, standX, standZ, jump: !groundOk, arrive: s.tick + Math.ceil(tRun / DT) });
    }

    let choice = null;
    if (wantSmash) choice = feasible.find((c) => c.y >= 2.25);
    if (!choice) choice = feasible.find((c) => c.y >= 0.85 && c.y <= 2.5 && !c.jump);
    if (!choice) choice = feasible.find((c) => !c.jump);
    if (!choice) {
      // Can't make it in time: chase the last reachable height anyway.
      const last = [...path].reverse().find((c) => c.y >= 0.3 && c.x * me.side > 0.35);
      if (!last) {
        plan.leave = true;
        return plan;
      }
      choice = { ...last, standX: last.x + me.side * 0.28, standZ: last.z - armZ * 0.5, jump: false, arrive: last.t };
    }

    plan.standX = choice.standX;
    plan.standZ = choice.standZ;
    if (this.rng() < L.misread * pressure) {
      // Misjudged the flight: off in depth or across.
      const e = (this.rng() < 0.5 ? -1 : 1) * (0.45 + this.rng() * 0.5);
      if (this.rng() < 0.6) plan.standX += e;
      else plan.standZ += e;
    }
    plan.jump = choice.jump;
    // Swing so the shuttle meets the racket at the sweet point: the first tick it enters reach.
    const feetY = choice.jump ? 0.6 : 0;
    let contactTick = choice.t;
    for (const pt of path) {
      if (pt.t > choice.t) break;
      if (pt.t < choice.arrive || pt.x * me.side <= 0) continue;
      if (inReachZone(choice.standX, feetY, choice.standZ, me.dir, pt.x, pt.y, pt.z, 0.05)) {
        contactTick = pt.t;
        break;
      }
    }
    plan.tick = contactTick;
    const contactY = choice.y;

    // Stroke selection, aiming away from where the opponent stands.
    const oppDepth = Math.abs(opp.x);
    const smart = this.rng() < L.aim;
    const nearNet = Math.abs(choice.x) < 2.3;
    plan.mod = 0;
    plan.aimD = null;
    if (contactY >= 2.2 && (choice.jump || wantSmash)) {
      plan.kind = 'power';
      plan.mod = choice.jump ? (this.rng() < 0.5 ? 1 : 0) : 1;
      if (smart) plan.aimD = oppDepth < 3.6 ? 5.0 : 2.6;
    } else if (contactY >= 1.9) {
      const drop = smart ? oppDepth > 4.2 : this.rng() < 0.35;
      plan.kind = drop ? 'soft' : 'power';
      plan.mod = drop && this.rng() < 0.4 ? 1 : 0;
      if (smart) plan.aimD = drop ? 0.8 : 5.9;
    } else if (Math.abs(choice.x) < 1.6 && contactY >= 1.65) {
      plan.kind = 'power'; // loose shuttle at the net: put it away
      if (smart) plan.aimD = oppDepth < 3 ? 3.4 : 1.6;
    } else if (nearNet && contactY < 1.5) {
      const netShot = smart ? oppDepth > 3.2 : this.rng() < 0.5;
      plan.kind = netShot ? 'soft' : 'power';
      if (smart) plan.aimD = netShot ? 0.4 : 5.9;
    } else {
      const soft = smart ? oppDepth > 4.6 : this.rng() < 0.3;
      plan.kind = soft ? 'soft' : 'power';
      if (!soft && contactY > 1.0 && L.id >= 3 && this.rng() < 0.35) plan.mod = 1; // drive
      if (smart) plan.aimD = soft ? 1.2 : plan.mod > 0 ? 5.2 : 5.9;
    }
    // Across: away from the opponent when aiming, otherwise somewhere loose in the court.
    if (smart) {
      const away = Math.abs(opp.z) > 0.25 ? -Math.sign(opp.z) : this.rng() < 0.5 ? -1 : 1;
      plan.aimZ = away * AIM_SIDE * (0.75 + this.rng() * 0.25);
    } else {
      plan.aimZ = (this.rng() * 2 - 1) * 1.2;
    }
    plan.aimZ = Math.max(-(SINGLES_Z - 0.5), Math.min(SINGLES_Z - 0.5, plan.aimZ));
    return plan;
  }
}
