import { DT, stepShuttle, judgeLanding, MAX_FLIGHT_TICKS, SINGLES_Z, DOUBLES_Z, teamOf, partnerOf } from './physics.js';
import { P, inReachZone } from './engine.js';
import { AIM_SIDE, AIM_SIDE_DOUBLES, isAttack } from './shots.js';

// points: rating gained for a win (the server holds the same table and a daily cap).
// bots: short joke names; the match picks one at random (or a club member's name + " bot").
export const BOT_LEVELS = [
  {
    id: 1,
    name: 'Mới cầm vợt',
    points: 2,
    bots: ['Nguyễn Tiến Minh', 'Lê Đức Phát', 'Nguyễn Hải Đăng', 'Phạm Cao Cường'],
    desc: 'Phông cầu và bỏ nhỏ bài bản, ít lỗi vặt — phù hợp khởi động giải đấu.',
    misread: 0.14,
    react: 0.28,
    speed: 0.78,
    timing: 0.06,
    judge: 0.85,
    smash: 0.26,
    jump: 0.14,
    aim: 0.46,
    color: '#A3E635', // never emerald: emerald is always the local player
  },
  {
    id: 2,
    name: 'Tập sự',
    points: 4,
    bots: ['Lee Zii Jia', 'Ng Tze Yong', 'Loh Kean Yew', 'Kunlavut Vitidsarn'],
    desc: 'Điều cầu phông sâu & bỏ nhỏ sát lưới, bắt đầu ép nhịp khi bạn sơ hở.',
    misread: 0.095,
    react: 0.21,
    speed: 0.86,
    timing: 0.044,
    judge: 0.55,
    smash: 0.42,
    jump: 0.26,
    aim: 0.64,
    color: '#60A5FA',
  },
  {
    id: 3,
    name: 'Phong trào',
    points: 7,
    bots: ['Shi Yuqi', 'Li Shifeng', 'Kodai Naraoka', 'Chou Tien Chen'],
    desc: 'Đánh chắc tay, phông - chặt - bỏ nhỏ biến hóa và sẵn sàng đập cầu cao.',
    misread: 0.06,
    react: 0.15,
    speed: 0.94,
    timing: 0.032,
    judge: 0.32,
    smash: 0.6,
    jump: 0.46,
    aim: 0.78,
    color: '#5EEAD4',
  },
  {
    id: 4,
    name: 'Chuyên nghiệp',
    points: 11,
    bots: ['Kento Momota', 'Anthony Ginting', 'Jonatan Christie', 'Lakshya Sen'],
    desc: 'Tốc độ cao, gài lưới hiểm, điều cầu hai góc và Jump Smash uy lực.',
    misread: 0.035,
    react: 0.11,
    speed: 1.0,
    timing: 0.022,
    judge: 0.18,
    smash: 0.76,
    jump: 0.68,
    aim: 0.88,
    color: '#FFB45E',
  },
  {
    id: 5,
    name: 'Huyền thoại',
    points: 16,
    bots: ['Viktor Axelsen', 'Lin Dan', 'Lee Chong Wei', 'Chen Long'],
    desc: 'Đẳng cấp vô địch thế giới — tốc độ, chiến thuật và độ chính xác cực cao.',
    misread: 0.018,
    react: 0.075,
    speed: 1.06,
    timing: 0.012,
    judge: 0.06,
    smash: 0.88,
    jump: 0.88,
    aim: 0.96,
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

// Coordinates doubles teams so two teammates never collide or chase the same shuttle:
// - Resolves shuttle ownership per rally hit (with Human Priority Assist + dynamic rescue for your bot partner)
// - Computes authentic BWF Front-Back (attacking) and Side-by-Side (defensive) cover positions
export class DoublesCoordinator {
  constructor(botSlots = []) {
    this.botSlots = new Set(botSlots);
    this.teamState = [
      { seq: -1, owner: 0, targetX: -3.3, targetZ: 0, calloutSeq: -1, defSide: [1, -1] },
      { seq: -1, owner: 1, targetX: 3.3, targetZ: 0, calloutSeq: -1, defSide: [-1, 1] },
    ];
  }

  // Predict rough contact location on team's side (cached per s.seq)
  predictForTeam(engine, team) {
    const s = engine.shuttle;
    const side = team === 0 ? -1 : 1;
    const sim = { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, net: s.net, landed: false };
    let best = null;
    let t = s.tick;
    while (!sim.landed && t < s.tick + MAX_FLIGHT_TICKS) {
      stepShuttle(sim);
      t++;
      if (sim.x * side > 0.35 && sim.y >= 0.45 && sim.y <= 2.4 && !best) {
        best = { x: sim.x, y: sim.y, z: sim.z, tick: t };
      }
    }
    if (!best) best = { x: sim.x, y: Math.max(0.3, sim.y), z: sim.z, tick: t };
    return { ...best, landX: sim.x, landZ: sim.z, net: sim.net, landTick: t };
  }

  // Returns which slot on `team` owns the current incoming shuttle
  ownerFor(engine, team) {
    const st = this.teamState[team];
    const s = engine.shuttle;
    if (!engine.isDoubles) return team;
    if (!s.active || s.landed || s.lastHitter == null || teamOf(s.lastHitter) === team) return -1;

    // On a doubles serve, strictly the designated diagonal receiver takes the return
    if (s.serve) {
      st.seq = s.seq;
      st.owner = engine.score.receiverSlot;
      return st.owner;
    }

    const slotA = team;
    const slotB = team + 2;
    const pA = engine.players[slotA];
    const pB = engine.players[slotB];
    const isBotA = this.botSlots.has(slotA);
    const isBotB = this.botSlots.has(slotB);

    if (st.seq !== s.seq) {
      st.seq = s.seq;
      const pred = this.predictForTeam(engine, team);
      st.targetX = pred.x;
      st.targetZ = pred.z;
      st.landTick = pred.landTick;

      const dA = Math.hypot(pA.x - pred.x, pA.z - pred.z);
      const dB = Math.hypot(pB.x - pred.x, pB.z - pred.z);
      const etaA = dA / Math.max(2.2, P.speed * (pA.speedMul || 1));
      const etaB = dB / Math.max(2.2, P.speed * (pB.speedMul || 1));

      if (!isBotA && isBotB) {
        // Human (slotA) + Bot Partner (slotB): True zone sharing & proactive partner coverage!
        // Partner bot immediately claims every shuttle closer to them or landing in their zone,
        // instead of forcing the human to chase the whole court.
        const botClearlyCloser = dB <= dA + 0.18 || etaB <= etaA + 0.06;
        const humanRightThere = dA <= 1.18 && dA < dB - 0.12;
        st.owner = humanRightThere ? slotA : botClearlyCloser ? slotB : slotA;
      } else if (isBotA && !isBotB) {
        const botClearlyCloser = dA <= dB + 0.18 || etaA <= etaB + 0.06;
        const humanRightThere = dB <= 1.18 && dB < dA - 0.12;
        st.owner = humanRightThere ? slotB : botClearlyCloser ? slotA : slotB;
      } else {
        // Both bots (or both humans): closer ETA wins, with small front-court bias near the net
        const netBonusA = Math.abs(pred.x) < 2.6 && Math.abs(pA.x) < Math.abs(pB.x) ? -0.08 : 0;
        const netBonusB = Math.abs(pred.x) < 2.6 && Math.abs(pB.x) < Math.abs(pA.x) ? -0.08 : 0;
        st.owner = etaA + netBonusA <= etaB + netBonusB ? slotA : slotB;
      }
    } else if (!isBotA && isBotB && st.owner === slotA) {
      // Dynamic rescue: if human isn't closing on the shuttle OR shuttle is near bot's zone, bot partner steps in proactively!
      const timeLeft = (st.landTick - s.tick) * DT;
      const dHuman = Math.hypot(pA.x - st.targetX, pA.z - st.targetZ);
      const dBot = Math.hypot(pB.x - st.targetX, pB.z - st.targetZ);
      const humanSpeed = Math.hypot(pA.vx, pA.vz);
      const humanClosing =
        humanSpeed > 0.35 && dHuman > 0.1
          ? (pA.vx * (st.targetX - pA.x) + pA.vz * (st.targetZ - pA.z)) / (dHuman * humanSpeed)
          : 0;
      const humanNotChasing = dHuman > 1.35 && humanClosing < 0.25 && dBot <= dHuman + 0.9;
      const botRightAtShuttle = dBot <= 1.55 && dHuman > 1.25;
      const urgentRescue = timeLeft < 0.95 && timeLeft > 0.10 && dHuman > 1.45 && dBot <= dHuman + 0.45;
      if (humanNotChasing || botRightAtShuttle || urgentRescue) {
        st.owner = slotB;
      }
    } else if (!isBotA && isBotB && st.owner === slotB) {
      // If human explicitly sprints right under the shuttle ahead of the bot, smoothly yield
      const dHuman = Math.hypot(pA.x - st.targetX, pA.z - st.targetZ);
      const dBot = Math.hypot(pB.x - st.targetX, pB.z - st.targetZ);
      if (dHuman < 0.85 && dBot > 1.55) {
        st.owner = slotA;
      }
    }

    // Emit one-time helpful callout when local player's bot partner claims a shuttle
    if (team === 0 && !isBotA && isBotB && st.owner === slotB && st.calloutSeq !== s.seq) {
      st.calloutSeq = s.seq;
      engine.onEvent('callout', { player: slotB, text: 'ĐỒNG ĐỘI BẮT!' });
    }
    return st.owner;
  }

  // Complementary cover position for a non-chasing teammate in authentic BWF doubles formation
  coverPos(engine, me) {
    const partnerIdx = partnerOf(me.idx, 'doubles');
    const partner = engine.players[partnerIdx];
    const s = engine.shuttle;
    const side = me.side;
    const team = me.team;
    const st = this.teamState[team];

    // Attacking (Front-Back) vs Defensive (Side-by-Side) formation
    const ourLastShot = s.lastHitter != null && teamOf(s.lastHitter) === team;
    const attacking = ourLastShot ? isAttack(s.shot) || s.shot === 'drop' || s.shot === 'net' || s.shot === 'serveShort' : s.active && Math.abs(s.x) > 4.2 && s.y < 1.8;

    let tx;
    let tz;
    if (attacking) {
      // Front-and-Back attacking formation
      const partnerBack = Math.abs(partner.x) > 3.15;
      tx = side * (partnerBack ? 1.9 : 4.45);
      const shZ = s.predict ? s.predict.z : s.z || 0;
      tz = partnerBack
        ? Math.max(-1.15, Math.min(1.15, shZ * 0.42))
        : Math.max(-1.15, Math.min(1.15, -partner.z * 0.3));
    } else {
      // Side-by-Side defensive formation (split left & right to defend smashes)
      tx = side * 3.85;
      // Hysteresis prevents side-flipping jitter when partner crosses near z = 0
      const pSlotLocal = me.idx < 2 ? 0 : 1;
      if (Math.abs(partner.z) > 0.32) {
        st.defSide[pSlotLocal] = partner.z >= 0 ? -1 : 1;
      }
      tz = st.defSide[pSlotLocal] * 1.52;
    }

    // Soft personal-space repulsion from partner so bots never crowd the teammate
    const dx = tx - partner.x;
    const dz = tz - partner.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.15 && d > 1e-3) {
      tx += (dx / d) * (1.15 - d);
      tz += (dz / d) * (1.15 - d);
    }
    tx = side < 0 ? Math.max(-P.maxX + 0.3, Math.min(-P.minX - 0.2, tx)) : Math.min(P.maxX - 0.3, Math.max(P.minX + 0.2, tx));
    tz = Math.max(-(DOUBLES_Z - 0.35), Math.min(DOUBLES_Z - 0.35, tz));
    return { tx, tz };
  }
}

export class Bot {
  constructor(levelId, idx = 1, rng = Math.random, coordinator = null) {
    this.level = BOT_LEVELS.find((l) => l.id === levelId) || BOT_LEVELS[0];
    this.idx = idx;
    this.rng = rng;
    this.coordinator = coordinator;
    this.t = 0;
    this.planSeq = -1;
    this.plan = null;
    this.planAt = 0;
    this.serveAt = null;
  }

  attach(engine) {
    if (engine.players[this.idx]) {
      // Human's doubles partner (slot 2 on team 0) gets dependable footwork even in early tournaments
      const isHumanPartner = engine.isDoubles && this.idx === 2;
      engine.players[this.idx].speedMul = isHumanPartner ? Math.max(0.88, this.level.speed) : this.level.speed;
    }
  }

  effLevel(engine) {
    const L = this.level;
    if (engine.isDoubles && this.idx === 2) {
      return {
        ...L,
        react: Math.min(0.14, L.react * 0.65),
        speed: Math.max(0.88, L.speed),
        misread: L.misread * 0.45,
        timing: Math.min(0.038, L.timing * 0.75),
        aim: Math.max(0.65, L.aim),
        smash: Math.max(0.45, L.smash),
      };
    }
    return L;
  }

  update(engine, dt) {
    this.t += dt;
    const me = engine.players[this.idx];
    if (!me) return;
    const opps = engine.players.filter((p) => p.team !== me.team);
    const opp = opps[0] || engine.players[1 - me.team];
    const inp = engine.inputs[this.idx];
    const s = engine.shuttle;
    inp.mx = 0;
    inp.mz = 0;
    const L = this.effLevel(engine);

    if (engine.phase === 'countdown') return;

    if (engine.phase === 'serve') {
      this.plan = null;
      if (engine.score.serverSlot !== this.idx) {
        this.serveAt = null;
        return;
      }
      if (this.serveAt == null) this.serveAt = this.t + 0.65 + this.rng() * 0.65;
      if (this.t >= this.serveAt) {
        this.serveAt = null;
        // Doubles bots prefer authentic low short serves (~75%), mixing occasional flick serves
        const high = engine.isDoubles
          ? this.rng() < (L.id === 1 ? 0.35 : 0.25)
          : this.rng() < (L.id === 1 ? 0.72 : 0.52);
        const sign = engine.courts.targetSign;
        const maxWide = engine.isDoubles ? 2.15 : 1.78;
        const wide = this.rng() < L.aim ? (this.rng() < 0.5 ? maxWide : 0.68) : 0.85 + this.rng() * (engine.isDoubles ? 1.15 : 0.8);
        inp.aimD = null;
        inp.aimZ = sign * wide;
        if (high) inp.power = true;
        else inp.soft = true;
      }
      return;
    }

    const incomingTeam = s.active && !s.landed && s.lastHitter != null && teamOf(s.lastHitter) !== me.team;
    const isOwner = !engine.isDoubles
      ? incomingTeam
      : incomingTeam && (this.coordinator ? this.coordinator.ownerFor(engine, me.team) === this.idx : (!s.serve || engine.score.receiverSlot === this.idx));

    if (isOwner && s.seq !== this.planSeq) {
      this.planSeq = s.seq;
      this.plan = null;
      this.planAt = this.t + L.react * (0.7 + this.rng() * 0.45);
    }
    if (isOwner && !this.plan && this.planSeq === s.seq && this.t >= this.planAt) {
      this.plan = this.makePlan(engine, me, opp, opps, L);
    }
    if (!isOwner) {
      this.plan = null;
    }

    let tx = me.side * P.baseX;
    let tz = 0;
    const plan = this.plan;
    if (plan && isOwner && plan.seq === s.seq && !plan.leave) {
      tx = plan.standX;
      tz = plan.standZ;
      const timeTo = (plan.tick - s.tick) * DT;
      const off = Math.hypot(me.x - plan.standX, me.z - plan.standZ);
      const missed = plan.swung && !inp.power && !inp.soft && !me.swing && (plan.tries || 0) < 2;
      if (missed || (!plan.swung && !plan.replanned && timeTo < 0.3 && off > 0.4)) {
        // Not going to make it, or swung at air: pick a later contact point and go again.
        const again = this.makePlan(engine, me, opp, opps, L);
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
    } else if (isOwner && !plan && this.coordinator) {
      // Pre-plan anticipation: start moving immediately toward the predicted landing zone so partner never freezes!
      const st = this.coordinator.teamState[me.team];
      tx = Math.max(-P.maxX + 0.25, Math.min(P.maxX - 0.25, st.targetX + me.side * 0.28));
      tz = Math.max(-P.maxZ + 0.25, Math.min(P.maxZ - 0.25, st.targetZ));
    } else if (engine.isDoubles && this.coordinator) {
      const cov = this.coordinator.coverPos(engine, me);
      tx = cov.tx;
      tz = cov.tz;
    } else if (!incomingTeam && s.active && !s.landed) {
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

  makePlan(engine, me, opp, opps = [opp], levelOverride = null) {
    const L = levelOverride || this.effLevel(engine);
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

    const verdict = judgeLanding(sim.x, sim.z, sim.net, s.lastHitter, s.serve ? s.serveTarget : null, engine.matchType);
    if (verdict.winner === me.team && (verdict.reason === 'net' || verdict.margin > L.judge)) {
      plan.leave = true;
      return plan;
    }

    const speed = P.speed * L.speed;
    const canJump = this.rng() < L.jump;
    const wantSmash = this.rng() < L.smash;
    // Stand cleanly behind and to the left of overhead shuttles so the player enters a textbook
    // Forehand overhead / round-the-head stance (never jammed into an awkward backhand smash!).
    const forehandSign = me.team === 0 ? 1 : -1;
    const armZ = forehandSign * 0.30;
    const feasible = [];
    for (const pt of path) {
      if (pt.x * me.side < 0.35) continue;
      const isOverhead = pt.y >= 1.95;
      const back = pt.y < 1.2 ? 0.28 + Math.min(0.9, (1.2 - pt.y) * 1.1) : isOverhead ? 0.42 : 0.28;
      const ptArmZ = forehandSign * (isOverhead ? 0.38 : 0.30);
      const standX = Math.max(-P.maxX, Math.min(P.maxX, pt.x + me.side * back));
      if (standX * me.side < P.minX) continue;
      const standZ = Math.max(-P.maxZ, Math.min(P.maxZ, pt.z - ptArmZ));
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

    // Tactical stroke selection: authentic badminton mix of Deep Clear (Phông), Net Drop/Slice (Bỏ nhỏ/Chặt),
    // Smash/Jump Smash (Đập cầu), and Flat Drive (Tạt cầu) with safe in-bounds depths so bots make fewer errors!
    const oppDepths = opps.map((o) => Math.abs(o.x));
    const oppDepth = engine.isDoubles ? Math.min(...oppDepths) : oppDepths[0] || 3.3;
    const oppBackDepth = engine.isDoubles ? Math.max(...oppDepths) : oppDepth;
    const smart = this.rng() < L.aim;
    const nearNet = Math.abs(choice.x) < 2.35;
    plan.mod = 0;
    plan.aimD = null;
    if (contactY >= 2.18 && (choice.jump || wantSmash) && Math.abs(choice.x) < 5.1) {
      // Overhead attacking opportunity: Smash or deceptive Drop when opponent stays deep
      const deceptiveDrop = smart && oppDepth > 4.2 && this.rng() < 0.32;
      if (deceptiveDrop) {
        plan.kind = 'soft';
        plan.mod = 1; // fast slice drop
        plan.aimD = 1.05 + this.rng() * 0.45;
      } else {
        plan.kind = 'power';
        plan.mod = choice.jump ? (this.rng() < 0.55 ? 1 : 0) : 1;
        plan.aimD = smart ? (oppBackDepth < 3.9 ? 4.9 : 3.2) : 3.7;
      }
    } else if (contactY >= 1.82) {
      // Mid/back overhead: intentionally alternate Deep Clear (Phông sâu) and Drop/Slice (Bỏ nhỏ)!
      const wantDrop = smart ? (oppDepth > 3.45 ? this.rng() < 0.62 : this.rng() < 0.25) : this.rng() < 0.4;
      plan.kind = wantDrop ? 'soft' : 'power';
      if (wantDrop) {
        plan.mod = this.rng() < 0.45 ? 1 : 0; // slice or soft drop
        plan.aimD = 0.95 + this.rng() * 0.55;
      } else {
        plan.mod = oppBackDepth < 3.3 ? 1 : 0; // attacking clear or high defensive clear
        plan.aimD = 5.65 + this.rng() * 0.48; // deep & safe inside 6.7m baseline
      }
    } else if (Math.abs(choice.x) < 1.65 && contactY >= 1.58) {
      plan.kind = 'power'; // loose shuttle at the net: put it away cleanly
      plan.aimD = smart ? (oppDepth < 3.1 ? 4.1 : 1.9) : 2.8;
    } else if (nearNet && contactY < 1.55) {
      // Tight net exchange: choose between tight Net Drop (Bỏ nhỏ lưới) and Deep Lift (Lốp sâu)
      const netShot = smart ? (oppDepth > 2.75 ? this.rng() < 0.65 : this.rng() < 0.3) : this.rng() < 0.5;
      plan.kind = netShot ? 'soft' : 'power';
      plan.aimD = netShot ? 0.55 + this.rng() * 0.38 : 5.65 + this.rng() * 0.45;
    } else {
      // Mid/low court: Mix flat Drive, soft Block/Drop, and deep Clear/Lift
      const soft = smart ? (oppDepth > 3.85 ? this.rng() < 0.55 : this.rng() < 0.24) : this.rng() < 0.32;
      plan.kind = soft ? 'soft' : 'power';
      if (!soft && contactY > 1.0 && L.id >= 2 && this.rng() < 0.45) plan.mod = 1; // fast flat drive
      plan.aimD = soft ? 1.15 + this.rng() * 0.45 : plan.mod > 0 ? 4.95 : 5.75 + this.rng() * 0.38;
    }

    // Lateral aim: in doubles pick the open seam or wide alley farthest from BOTH opponents
    const sideClamp = engine.isDoubles ? DOUBLES_Z - 0.42 : SINGLES_Z - 0.5;
    if (smart && engine.isDoubles && opps.length >= 2) {
      const candidates = [-AIM_SIDE_DOUBLES, -1.45, 0, 1.45, AIM_SIDE_DOUBLES];
      let bestZ = 0;
      let bestScore = -1;
      for (const cz of candidates) {
        const minGap = Math.min(...opps.map((o) => Math.abs(o.z - cz)));
        const jitter = this.rng() * 0.25;
        if (minGap + jitter > bestScore) {
          bestScore = minGap + jitter;
          bestZ = cz;
        }
      }
      plan.aimZ = bestZ;
    } else if (smart) {
      const sideTarget = engine.isDoubles ? AIM_SIDE_DOUBLES : AIM_SIDE;
      const away = Math.abs(opp.z) > 0.25 ? -Math.sign(opp.z) : this.rng() < 0.5 ? -1 : 1;
      plan.aimZ = away * sideTarget * (0.75 + this.rng() * 0.25);
    } else {
      plan.aimZ = (this.rng() * 2 - 1) * (engine.isDoubles ? 1.85 : 1.2);
    }
    plan.aimZ = Math.max(-sideClamp, Math.min(sideClamp, plan.aimZ));
    return plan;
  }
}
