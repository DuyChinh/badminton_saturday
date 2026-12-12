import { HALF, NET_H, SHORT_SERVICE, DOUBLES_LONG_SERVICE } from './physics.js';
import { SHOT_INFO } from './shots.js';
import { P } from './engine.js';

const SINGLES_Z = 2.59;
const DOUBLES_Z = 3.05;
const PERSP_X = 0.035;
const PERSP_Y = 0.17;

const COURT_GREEN = '#1F6F4E';
const COURT_OUT = '#16523A';
const LINE = 'rgba(255,255,255,0.92)';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

const READY = 1.05;

// Racket angle (radians, facing +x, y up) over a swing.
function racketAngle(sw, kind, celebrate) {
  if (celebrate > 0) return 1.45;
  if (sw == null) return READY;
  const t = Math.min(1, sw / P.swingTime);
  if (kind === 'soft') {
    const a = t < 0.25 ? lerp(READY, 2.4, t / 0.25) : lerp(2.4, 0.2, easeOutCubic((t - 0.25) / 0.75));
    return a;
  }
  if (t < 0.18) return lerp(READY, 3.1, t / 0.18);
  return lerp(3.1, -0.7, easeOutCubic((t - 0.18) / 0.82));
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.scale = 60;
    this.zoomScale = 60;
    this.cx = 0;
    this.groundY = 0;
    this.particles = [];
    this.texts = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '255,255,255';
    this.excite = 0;
    this.crowdWave = 0;
    this.time = 0;
    this.landMark = null;
    this.colors = ['#10B981', '#FF7A45'];
    this.names = ['Bạn', 'Đối thủ'];
    this.bg = null;
    this.crowd = [];
    this.hitStop = 0;
  }

  setPlayers(names, colors) {
    this.names = names;
    if (colors) this.colors = colors;
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.baseScale = Math.min(w / 16.8, h / 7.6);
    this.zoomScale = this.baseScale;
    this.cx = w / 2;
    this.groundY = h * 0.7;
    this.buildBackground();
    if (!this.fontsHooked && document.fonts?.ready) {
      this.fontsHooked = true;
      document.fonts.ready.then(() => this.w && this.buildBackground());
    }
  }

  // ------------------------------------------------------------ projection

  px(x, y, z = 0) {
    const s = this.scale;
    return this.cx + x * s * (1 + z * PERSP_X);
  }

  py(x, y, z = 0) {
    const s = this.scale;
    return this.groundY + z * s * PERSP_Y - y * s * (1 + z * PERSP_X);
  }

  // ------------------------------------------------------------ static scenery

  buildBackground() {
    const off = document.createElement('canvas');
    off.width = Math.round(this.w * this.dpr);
    off.height = Math.round(this.h * this.dpr);
    const g = off.getContext('2d');
    g.scale(this.dpr, this.dpr);
    const { w, h } = this;

    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#05100C');
    sky.addColorStop(0.55, '#0B1F18');
    sky.addColorStop(1, '#06120D');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // roof trusses and lights
    g.strokeStyle = 'rgba(255,255,255,0.04)';
    g.lineWidth = 2;
    for (let i = -2; i < 14; i++) {
      const x = (w / 12) * i;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + w / 24, h * 0.12);
      g.lineTo(x + w / 12, 0);
      g.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const x = (w / 6) * (i + 0.5);
      const rg = g.createRadialGradient(x, h * 0.03, 2, x, h * 0.03, h * 0.5);
      rg.addColorStop(0, 'rgba(255,250,225,0.20)');
      rg.addColorStop(1, 'rgba(255,250,225,0)');
      g.fillStyle = rg;
      g.fillRect(x - h * 0.5, 0, h, h * 0.55);
      g.fillStyle = 'rgba(255,252,235,0.9)';
      g.beginPath();
      g.ellipse(x, h * 0.03, 10, 3, 0, 0, Math.PI * 2);
      g.fill();
    }

    // stands
    const standTop = h * 0.13;
    const standBottom = this.groundY - this.baseScale * 0.95;
    const stands = g.createLinearGradient(0, standTop, 0, standBottom);
    stands.addColorStop(0, '#0E2A20');
    stands.addColorStop(1, '#123629');
    g.fillStyle = stands;
    g.fillRect(0, standTop, w, standBottom - standTop);
    const rows = 7;
    this.crowd = [];
    const palette = ['#E8F4EE', '#10B981', '#FFB45E', '#FF7A45', '#A78BFA', '#5EEAD4', '#F472B6', '#FDE68A', '#93C5FD', '#C4CCD4'];
    for (let r = 0; r < rows; r++) {
      const y = lerp(standTop + 10, standBottom - 8, r / (rows - 1));
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, y + 6, w, 3);
      const size = lerp(4, 7, r / (rows - 1));
      for (let x = (r % 2) * size; x < w; x += size * 2.3) {
        if (Math.random() < 0.12) continue;
        this.crowd.push({ x: x + Math.random() * 3, y, size, c: palette[(Math.random() * palette.length) | 0], ph: Math.random() * Math.PI * 2, row: r });
      }
    }
    // Pre-render each row (in two interleaved halves so neighbours bob out of step).
    this.crowdRows = [];
    for (let r = 0; r < rows; r++) {
      for (let half = 0; half < 2; half++) {
        const members = this.crowd.filter((c, i) => c.row === r && i % 2 === half);
        if (!members.length) continue;
        const size = members[0].size;
        const top = members[0].y - size * 1.2;
        const hgt = size * 3;
        const cv = document.createElement('canvas');
        cv.width = Math.round(w * this.dpr);
        cv.height = Math.round(hgt * this.dpr);
        const cg = cv.getContext('2d');
        cg.scale(this.dpr, this.dpr);
        cg.globalAlpha = 0.5 + 0.1 * r;
        for (const c of members) {
          const y = c.y - top;
          cg.fillStyle = c.c;
          cg.beginPath();
          cg.arc(c.x, y, c.size * 0.5, 0, Math.PI * 2);
          cg.fill();
          cg.fillRect(c.x - c.size * 0.55, y + c.size * 0.4, c.size * 1.1, c.size * 0.9);
        }
        this.crowdRows.push({ cv, top, hgt, ph: r * 1.7 + half * Math.PI });
      }
    }

    // LED boards along the court
    const boardY = standBottom;
    const boardH = Math.max(14, this.baseScale * 0.38);
    const bgrad = g.createLinearGradient(0, boardY, 0, boardY + boardH);
    bgrad.addColorStop(0, '#06261B');
    bgrad.addColorStop(1, '#0A3324');
    g.fillStyle = bgrad;
    g.fillRect(0, boardY, w, boardH);
    g.fillStyle = 'rgba(52,211,153,0.9)';
    g.fillRect(0, boardY, w, 2);
    g.font = `800 ${Math.round(boardH * 0.55)}px "Bricolage Grotesque", system-ui, sans-serif`;
    g.textBaseline = 'middle';
    const msgs = ['SATURDAY BADMINTON CLUB', '★', 'ĐẤU TRƯỜNG THỨ BẢY', '★', 'SMASH · DROP · CLEAR', '★'];
    let tx = 12;
    let k = 0;
    while (tx < w) {
      const m = msgs[k % msgs.length];
      g.fillStyle = m === '★' ? '#FFB45E' : k % 4 === 0 ? '#E8F4EE' : '#34D399';
      g.fillText(m, tx, boardY + boardH / 2 + 1);
      tx += g.measureText(m).width + 26;
      k++;
    }
    this.boardBottom = boardY + boardH;

    // floor around the court
    const fl = g.createLinearGradient(0, this.boardBottom, 0, h);
    fl.addColorStop(0, '#0F3D2C');
    fl.addColorStop(1, '#0A2A1F');
    g.fillStyle = fl;
    g.fillRect(0, this.boardBottom, w, h - this.boardBottom);

    this.bg = off;
  }

  // ------------------------------------------------------------ fx feed

  event(type, d) {
    if (type === 'hit') {
      const info = SHOT_INFO[d.shot] || { label: '', color: '#fff' };
      const strong = d.shot === 'smash' || d.shot === 'jumpSmash' || d.shot === 'kill';
      const label = strong ? `${info.label} ${d.kmh} km/h` : info.label;
      this.texts.push({ x: d.x, y: d.y + 0.55, text: label, color: info.color, t: 0, life: strong ? 1.3 : 0.9, size: strong ? 1.2 : 0.85 });
      if (d.perfect) this.texts.push({ x: d.x, y: d.y + 1.05, text: 'PERFECT!', color: '#FDE68A', t: 0, life: 1.0, size: 1.05, glow: true });
      const n = strong ? 22 : 8;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (strong ? 4 : 2) * (0.4 + Math.random());
        this.particles.push({ x: d.x, y: d.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.4, t: 0, c: strong ? '#FFD7A0' : '#FFFFFF', r: strong ? 2.4 : 1.6, g: 3 });
      }
      if (strong) {
        this.shake = Math.max(this.shake, d.shot === 'jumpSmash' ? 0.5 : 0.32);
        this.hitStop = 0.05;
        this.flash = 0.18;
        this.flashColor = '255,190,140';
      }
      this.excite = Math.min(1, this.excite + 0.05 + (d.rally > 8 ? 0.05 : 0));
    } else if (type === 'land') {
      this.landMark = { x: d.x, t: 0, net: d.net };
      for (let i = 0; i < 12; i++) {
        this.particles.push({ x: d.x, y: 0.02, vx: (Math.random() - 0.5) * 3, vy: Math.random() * 2, life: 0.5, t: 0, c: 'rgba(230,255,240,0.8)', r: 1.5, g: 6 });
      }
    } else if (type === 'point') {
      const CALLS = { out: 'OUT!', short: 'NGẮN!', net: 'LƯỚI!', delay: 'LỖI GIAO!', in: 'IN' };
      const call = CALLS[d.reason] || '';
      const x = d.reason === 'net' ? 0 : d.landX ?? 0;
      if (call) this.texts.push({ x, y: 1.0, text: call, color: d.reason === 'in' ? '#34D399' : '#FF6B6B', t: 0, life: 1.4, size: 1.5, glow: true });
      this.excite = Math.min(1, this.excite + 0.35);
      this.crowdWave = 1.6;
    } else if (type === 'over') {
      this.crowdWave = 3;
      this.excite = 1;
      if (d.winner !== 0) return;
      for (let i = 0; i < 160; i++) {
        this.particles.push({ x: (Math.random() - 0.5) * 16, y: 7 + Math.random() * 3, vx: (Math.random() - 0.5) * 1.5, vy: -Math.random() * 2, life: 4 + Math.random() * 2, t: 0, c: ['#FDE68A', '#34D399', '#FF7A45', '#A78BFA', '#5EEAD4'][i % 5], r: 3, g: 0.6, confetti: true, rot: Math.random() * 6 });
      }
    }
  }

  // ------------------------------------------------------------ frame

  draw(engine, dt, opts = {}) {
    const g = this.ctx;
    this.time += dt;
    if (this.hitStop > 0) this.hitStop -= dt;
    const replay = engine.replay;
    const frame = replay ? replay.frames[Math.min(replay.frames.length - 1, Math.floor(replay.pos))] : null;
    const shuttle = frame ? frame.s : engine.shuttle;
    const players = frame
      ? frame.p.map((fp, i) => ({ ...engine.players[i], x: fp.x, y: fp.y, swing: fp.sw != null ? { t: fp.sw, kind: fp.k } : null, run: fp.run, vx: fp.vx, celebrate: 0, slump: 0, onGround: fp.y <= 0.001 }))
      : engine.players;

    // camera: zoom out to keep a high shuttle in frame
    const top = Math.max(6.4, (shuttle.active ? shuttle.y : 0) + 1.1);
    const want = Math.min(this.baseScale, (this.groundY - 24) / top);
    this.zoomScale += (want - this.zoomScale) * Math.min(1, dt * 3.5);
    this.scale = Math.max(this.zoomScale, this.baseScale * 0.55);

    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      const m = this.shake * 9;
      sx = (Math.random() - 0.5) * m;
      sy = (Math.random() - 0.5) * m;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }
    if (this.bg) g.drawImage(this.bg, 0, 0, this.w, this.h);
    this.drawCrowd(g, dt);
    g.save();
    g.translate(sx, sy);

    this.drawCourt(g);
    this.drawLandMark(g, dt);
    if (opts.assist && shuttle.active && !shuttle.landed && engine.shuttle.lastHitter === 1 && engine.shuttle.predict && !frame) {
      this.drawPredict(g, engine.shuttle.predict.x);
    }
    this.drawShadow(g, shuttle);
    this.drawNet(g, 'back');
    players.forEach((p, i) => this.drawPlayer(g, p, i, engine.phase));
    this.drawNet(g, 'front');
    if (!frame) this.drawTrail(g, engine);
    if (shuttle.active || engine.phase === 'serve') this.drawShuttle(g, shuttle);
    this.drawParticles(g, dt);
    this.drawTexts(g, dt);
    this.drawOffscreen(g, shuttle);
    g.restore();

    if (this.flash > 0) {
      g.fillStyle = `rgba(${this.flashColor},${this.flash})`;
      g.fillRect(0, 0, this.w, this.h);
      this.flash = Math.max(0, this.flash - dt * 1.4);
    }
    if (frame) this.drawReplayChrome(g, replay);
    this.excite = Math.max(0.08, this.excite - dt * 0.03);
  }

  drawCrowd(g, dt) {
    this.crowdWave = Math.max(0, this.crowdWave - dt);
    const amp = 0.6 + this.excite * 1.6 + this.crowdWave * 2.4;
    const t = this.time;
    const rate = 3 + this.crowdWave * 4;
    for (const row of this.crowdRows || []) {
      const bob = Math.max(0, Math.sin(t * rate + row.ph) * amp);
      g.drawImage(row.cv, 0, row.top - bob, this.w, row.hgt);
    }
  }

  floorPoly(g, x0, x1, z0, z1) {
    g.beginPath();
    g.moveTo(this.px(x0, 0, z0), this.py(x0, 0, z0));
    g.lineTo(this.px(x1, 0, z0), this.py(x1, 0, z0));
    g.lineTo(this.px(x1, 0, z1), this.py(x1, 0, z1));
    g.lineTo(this.px(x0, 0, z1), this.py(x0, 0, z1));
    g.closePath();
  }

  line3(g, x0, z0, x1, z1) {
    g.beginPath();
    g.moveTo(this.px(x0, 0, z0), this.py(x0, 0, z0));
    g.lineTo(this.px(x1, 0, z1), this.py(x1, 0, z1));
    g.stroke();
  }

  drawCourt(g) {
    // surround
    g.fillStyle = COURT_OUT;
    this.floorPoly(g, -HALF - 1.6, HALF + 1.6, -DOUBLES_Z - 1.0, DOUBLES_Z + 1.4);
    g.fill();
    g.fillStyle = COURT_GREEN;
    this.floorPoly(g, -HALF, HALF, -DOUBLES_Z, DOUBLES_Z);
    g.fill();
    // light pool on the court
    const lg = g.createRadialGradient(this.cx, this.groundY, 10, this.cx, this.groundY, this.scale * 8);
    lg.addColorStop(0, 'rgba(255,255,230,0.10)');
    lg.addColorStop(1, 'rgba(255,255,230,0)');
    g.fillStyle = lg;
    this.floorPoly(g, -HALF, HALF, -DOUBLES_Z, DOUBLES_Z);
    g.fill();

    g.strokeStyle = LINE;
    g.lineWidth = Math.max(1.2, this.scale * 0.035);
    for (const z of [-DOUBLES_Z, -SINGLES_Z, SINGLES_Z, DOUBLES_Z]) this.line3(g, -HALF, z, HALF, z);
    for (const x of [-HALF, -DOUBLES_LONG_SERVICE, -SHORT_SERVICE, SHORT_SERVICE, DOUBLES_LONG_SERVICE, HALF]) this.line3(g, x, -DOUBLES_Z, x, DOUBLES_Z);
    this.line3(g, -HALF, 0, -SHORT_SERVICE, 0);
    this.line3(g, SHORT_SERVICE, 0, HALF, 0);
  }

  drawNet(g, part) {
    const zf = -DOUBLES_Z - 0.1;
    const zn = DOUBLES_Z + 0.1;
    const post = (z) => {
      g.strokeStyle = '#D7E3DC';
      g.lineWidth = Math.max(2, this.scale * 0.05);
      g.beginPath();
      g.moveTo(this.px(0, 0, z), this.py(0, 0, z));
      g.lineTo(this.px(0, NET_H + 0.02, z), this.py(0, NET_H + 0.02, z));
      g.stroke();
    };
    if (part === 'back') {
      post(zf);
      // mesh
      g.fillStyle = 'rgba(10,20,16,0.35)';
      g.beginPath();
      g.moveTo(this.px(0, NET_H, zf), this.py(0, NET_H, zf));
      g.lineTo(this.px(0, NET_H, zn), this.py(0, NET_H, zn));
      g.lineTo(this.px(0, 0.76, zn), this.py(0, 0.76, zn));
      g.lineTo(this.px(0, 0.76, zf), this.py(0, 0.76, zf));
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(220,235,228,0.22)';
      g.lineWidth = 1;
      for (let i = 1; i < 8; i++) {
        const y = lerp(0.76, NET_H, i / 8);
        g.beginPath();
        g.moveTo(this.px(0, y, zf), this.py(0, y, zf));
        g.lineTo(this.px(0, y, zn), this.py(0, y, zn));
        g.stroke();
      }
      for (let i = 0; i <= 24; i++) {
        const z = lerp(zf, zn, i / 24);
        g.beginPath();
        g.moveTo(this.px(0, 0.76, z), this.py(0, 0.76, z));
        g.lineTo(this.px(0, NET_H, z), this.py(0, NET_H, z));
        g.stroke();
      }
    } else {
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = Math.max(2, this.scale * 0.06);
      g.beginPath();
      g.moveTo(this.px(0, NET_H, zf), this.py(0, NET_H, zf));
      g.lineTo(this.px(0, NET_H, zn), this.py(0, NET_H, zn));
      g.stroke();
      post(zn);
    }
  }

  drawShadow(g, s) {
    if (!s.active) return;
    const x = this.px(s.x, 0);
    const y = this.py(s.x, 0);
    const a = Math.max(0.12, 0.5 - s.y * 0.05);
    g.fillStyle = `rgba(0,0,0,${a})`;
    g.beginPath();
    g.ellipse(x, y, Math.max(3, this.scale * 0.09), Math.max(1.5, this.scale * 0.035), 0, 0, Math.PI * 2);
    g.fill();
  }

  drawPredict(g, x) {
    const cx = this.px(x, 0);
    const cy = this.py(x, 0);
    const pulse = 1 + Math.sin(this.time * 8) * 0.15;
    g.strokeStyle = 'rgba(253,230,138,0.8)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(cx, cy, this.scale * 0.22 * pulse, this.scale * 0.08 * pulse, 0, 0, Math.PI * 2);
    g.stroke();
  }

  drawLandMark(g, dt) {
    const m = this.landMark;
    if (!m) return;
    m.t += dt;
    if (m.t > 3.2) {
      this.landMark = null;
      return;
    }
    if (m.net) return;
    const inCourt = Math.abs(m.x) <= HALF + 0.02;
    const cx = this.px(m.x, 0);
    const cy = this.py(m.x, 0);
    const a = Math.min(1, 3.2 - m.t);
    g.fillStyle = inCourt ? `rgba(52,211,153,${0.55 * a})` : `rgba(255,107,107,${0.6 * a})`;
    g.beginPath();
    g.ellipse(cx, cy, this.scale * 0.12, this.scale * 0.05, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `rgba(255,255,255,${0.8 * a})`;
    g.lineWidth = 1.5;
    const r = this.scale * (0.12 + m.t * 0.25);
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.38, 0, 0, Math.PI * 2);
    g.stroke();
  }

  drawPlayer(g, p, i, phase) {
    const s = this.scale;
    const color = this.colors[i];
    const facing = p.dir;
    const bx = this.px(p.x, 0);
    const feetY = this.py(p.x, p.y);
    const M = (v) => v * s;
    const air = !p.onGround;
    const moving = Math.abs(p.vx) > 0.3;
    const celebrate = p.celebrate > 0 && phase !== 'rally';
    const slump = p.slump > 0 && phase !== 'rally';
    const bounce = celebrate ? Math.abs(Math.sin(this.time * 10)) * M(0.18) : 0;
    const fy = feetY - bounce;

    // shadow
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.ellipse(bx, this.py(p.x, 0), M(0.38), M(0.09), 0, 0, Math.PI * 2);
    g.fill();

    const lean = slump ? 0.25 : moving ? Math.max(-0.25, Math.min(0.25, p.vx * 0.04)) : 0;
    const hipX = bx;
    const hipY = fy - M(0.92);
    const shX = hipX + Math.sin(lean) * M(0.5);
    const shY = hipY - M(0.52) * Math.cos(lean) + (slump ? M(0.05) : 0);

    // legs
    g.lineCap = 'round';
    g.strokeStyle = '#E9C4A0';
    g.lineWidth = M(0.11);
    const ph = p.run * 2.2;
    const stride = air ? 0.5 : moving ? Math.sin(ph) * 0.55 : 0.18;
    for (const sgn of [1, -1]) {
      const a = stride * sgn;
      const kneeX = hipX + Math.sin(a) * M(0.45) + (air ? facing * M(0.12) : 0);
      const kneeY = hipY + Math.cos(a) * M(0.45) - (air ? M(0.12) : 0);
      const footX = kneeX + Math.sin(a * 0.4 - (air ? 0.6 * facing : 0)) * M(0.46);
      const footY = air ? kneeY + M(0.38) : fy;
      g.beginPath();
      g.moveTo(hipX, hipY);
      g.lineTo(kneeX, kneeY);
      g.lineTo(footX, footY);
      g.stroke();
      g.fillStyle = '#F4F7F5';
      g.beginPath();
      g.ellipse(footX + facing * M(0.06), footY - M(0.02), M(0.1), M(0.045), 0, 0, Math.PI * 2);
      g.fill();
    }

    // shorts + shirt
    g.fillStyle = '#0E1B16';
    g.beginPath();
    g.ellipse(hipX, hipY + M(0.05), M(0.17), M(0.13), 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = M(0.3);
    g.beginPath();
    g.moveTo(hipX, hipY);
    g.lineTo(shX, shY + M(0.06));
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = M(0.05);
    g.beginPath();
    g.moveTo(hipX + facing * M(0.08), hipY - M(0.05));
    g.lineTo(shX + facing * M(0.08), shY + M(0.12));
    g.stroke();

    // head
    const headX = shX + facing * M(0.03) + (slump ? facing * M(0.08) : 0);
    const headY = shY - M(0.2) + (slump ? M(0.06) : 0);
    g.fillStyle = '#E9C4A0';
    g.beginPath();
    g.arc(headX, headY, M(0.13), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1B1410';
    g.beginPath();
    g.arc(headX - facing * M(0.02), headY - M(0.03), M(0.135), Math.PI * 0.95, Math.PI * 2.05);
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = M(0.04);
    g.beginPath();
    g.arc(headX, headY, M(0.125), Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();

    // off arm
    g.strokeStyle = '#E9C4A0';
    g.lineWidth = M(0.085);
    g.beginPath();
    g.moveTo(shX, shY + M(0.05));
    // Off arm: thrown up in celebration, raised for balance in a swing, otherwise relaxed forward.
    const offA = celebrate ? 1.4 : p.swing ? 0.6 : -0.7;
    const offX = shX - facing * M(0.04) + facing * Math.cos(offA) * M(0.5) * (celebrate ? -0.3 : 1);
    const offY = shY + M(0.05) - Math.sin(offA) * M(0.5);
    g.lineTo(offX, offY);
    g.stroke();

    // racket arm
    const ang = racketAngle(p.swing ? p.swing.t : null, p.swing?.kind, celebrate ? 1 : 0);
    const ca = Math.cos(ang) * facing;
    const sa = Math.sin(ang);
    const elbowX = shX + ca * M(0.3);
    const elbowY = shY - sa * M(0.3);
    const handX = shX + ca * M(0.62);
    const handY = shY - sa * M(0.62);
    g.beginPath();
    g.moveTo(shX, shY + M(0.02));
    g.lineTo(elbowX, elbowY);
    g.lineTo(handX, handY);
    g.stroke();
    const headCX = handX + ca * M(0.52);
    const headCY = handY - sa * M(0.52);

    // swing arc
    if (p.swing && p.swing.t < P.swingTime) {
      const t0 = Math.max(0, p.swing.t - 0.09);
      g.strokeStyle = p.swing.kind === 'power' ? 'rgba(255,214,150,0.45)' : 'rgba(200,190,255,0.4)';
      g.lineWidth = M(0.16);
      g.beginPath();
      for (let k = 0; k <= 8; k++) {
        const tt = lerp(t0, p.swing.t, k / 8);
        const a = racketAngle(tt, p.swing.kind, 0);
        const X = shX + Math.cos(a) * facing * M(1.1);
        const Y = shY - Math.sin(a) * M(1.1);
        if (k === 0) g.moveTo(X, Y);
        else g.lineTo(X, Y);
      }
      g.stroke();
    }

    g.strokeStyle = '#2B2B2B';
    g.lineWidth = M(0.035);
    g.beginPath();
    g.moveTo(handX, handY);
    g.lineTo(handX + ca * M(0.3), handY - sa * M(0.3));
    g.stroke();
    g.save();
    g.translate(headCX, headCY);
    g.rotate(-Math.atan2(sa, ca));
    g.strokeStyle = color;
    g.lineWidth = M(0.035);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.ellipse(0, 0, M(0.17), M(0.12), 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();

    // name + stamina over the head
    const tagY = headY - M(0.35);
    g.font = `700 ${Math.max(10, Math.round(s * 0.2))}px "Be Vietnam Pro", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.fillStyle = 'rgba(232,244,238,0.85)';
    g.fillText(this.names[i] || '', headX, tagY - 6);
    const bw = M(0.7);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(headX - bw / 2, tagY - 2, bw, 4);
    const st = Math.max(0, Math.min(100, p.stamina)) / 100;
    g.fillStyle = st < 0.22 ? '#FF6B6B' : st < 0.5 ? '#FFB45E' : '#34D399';
    g.fillRect(headX - bw / 2, tagY - 2, bw * st, 4);
  }

  drawTrail(g, engine) {
    const tr = engine.trail;
    if (tr.length < 4) return;
    const info = SHOT_INFO[engine.shuttle.shot];
    const hot = engine.shuttle.shot === 'smash' || engine.shuttle.shot === 'jumpSmash' || engine.shuttle.shot === 'kill';
    const col = hot ? '255,120,70' : info && engine.shuttle.shot?.startsWith('drop') ? '196,181,253' : '255,255,255';
    const n = tr.length / 2;
    g.lineCap = 'round';
    for (let i = 1; i < n; i++) {
      const a = (i / n) * (hot ? 0.75 : 0.4);
      g.strokeStyle = `rgba(${col},${a})`;
      g.lineWidth = (hot ? 5 : 3) * (i / n);
      g.beginPath();
      g.moveTo(this.px(tr[(i - 1) * 2], tr[(i - 1) * 2 + 1]), this.py(tr[(i - 1) * 2], tr[(i - 1) * 2 + 1]));
      g.lineTo(this.px(tr[i * 2], tr[i * 2 + 1]), this.py(tr[i * 2], tr[i * 2 + 1]));
      g.stroke();
    }
  }

  drawShuttle(g, s) {
    const x = this.px(s.x, s.y);
    const y = this.py(s.x, s.y);
    const sp = Math.hypot(s.vx, s.vy);
    let ang = sp > 0.5 ? Math.atan2(-s.vy, s.vx) : Math.PI / 2;
    if (s.landed) ang = Math.PI * 0.9;
    const L = Math.max(9, this.scale * 0.16);
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    // skirt trails behind the cork
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.moveTo(0, -L * 0.2);
    g.lineTo(-L, -L * 0.45);
    g.lineTo(-L, L * 0.45);
    g.lineTo(0, L * 0.2);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(160,170,165,0.8)';
    g.lineWidth = 1;
    for (const k of [-0.25, 0, 0.25]) {
      g.beginPath();
      g.moveTo(0, k * L * 0.5);
      g.lineTo(-L, k * L * 1.6);
      g.stroke();
    }
    g.fillStyle = '#F2EBDD';
    g.beginPath();
    g.arc(L * 0.12, 0, L * 0.24, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#10B981';
    g.fillRect(-L * 0.06, -L * 0.22, L * 0.08, L * 0.44);
    g.restore();
  }

  drawParticles(g, dt) {
    const keep = [];
    for (const q of this.particles) {
      q.t += dt;
      if (q.t > q.life) continue;
      q.vy -= q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const a = 1 - q.t / q.life;
      g.globalAlpha = Math.min(1, a * 1.5);
      g.fillStyle = q.c;
      if (q.confetti) {
        q.rot += dt * 6;
        g.save();
        g.translate(this.px(q.x, q.y), this.py(q.x, q.y));
        g.rotate(q.rot);
        g.fillRect(-3, -1.5, 6, 3);
        g.restore();
      } else {
        g.beginPath();
        g.arc(this.px(q.x, q.y), this.py(q.x, q.y), q.r, 0, Math.PI * 2);
        g.fill();
      }
      keep.push(q);
    }
    g.globalAlpha = 1;
    this.particles = keep;
  }

  drawTexts(g, dt) {
    const keep = [];
    g.textAlign = 'center';
    for (const t of this.texts) {
      t.t += dt;
      if (t.t > t.life) continue;
      const k = t.t / t.life;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15) * 0.3);
      const size = Math.round(Math.max(12, this.scale * 0.32 * t.size) * pop);
      const X = Math.max(80, Math.min(this.w - 80, this.px(t.x, t.y)));
      const Y = this.py(t.x, t.y + k * 0.6);
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      g.font = `800 ${size}px "Bricolage Grotesque", system-ui, sans-serif`;
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.strokeText(t.text, X, Y);
      if (t.glow) {
        g.shadowColor = t.color;
        g.shadowBlur = 16;
      }
      g.fillStyle = t.color;
      g.fillText(t.text, X, Y);
      g.shadowBlur = 0;
      keep.push(t);
    }
    g.globalAlpha = 1;
    this.texts = keep;
  }

  drawOffscreen(g, s) {
    if (!s.active) return;
    const y = this.py(s.x, s.y);
    if (y > 6) return;
    const x = this.px(s.x, s.y);
    g.fillStyle = 'rgba(253,230,138,0.95)';
    g.beginPath();
    g.moveTo(x, 6);
    g.lineTo(x - 7, 18);
    g.lineTo(x + 7, 18);
    g.closePath();
    g.fill();
    g.font = '700 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(`${s.y.toFixed(1)}m`, x, 31);
  }

  drawReplayChrome(g, replay) {
    const barH = this.h * 0.07;
    g.fillStyle = 'rgba(0,0,0,0.85)';
    g.fillRect(0, 0, this.w, barH);
    g.fillRect(0, this.h - barH, this.w, barH);
    const blink = Math.sin(this.time * 6) > 0;
    g.fillStyle = blink ? '#FF3D5A' : 'rgba(255,61,90,0.4)';
    g.beginPath();
    g.arc(22, barH / 2, 6, 0, Math.PI * 2);
    g.fill();
    g.font = `800 ${Math.round(barH * 0.42)}px "Bricolage Grotesque", system-ui, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#FFFFFF';
    g.fillText(replay.reason === 'hawkeye' ? 'HAWK-EYE · XEM LẠI' : 'REPLAY · QUAY CHẬM', 36, barH / 2 + 1);
    g.textBaseline = 'alphabetic';
    if (replay.reason === 'hawkeye' && replay.pos > replay.frames.length * 0.55) this.drawHawkEye(g, replay);
  }

  drawHawkEye(g, r) {
    const w = Math.min(260, this.w * 0.36);
    const h = w * 0.62;
    const x0 = this.w - w - 16;
    const y0 = this.h * 0.09;
    g.fillStyle = 'rgba(6,14,11,0.92)';
    g.strokeStyle = 'rgba(94,234,212,0.6)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(x0, y0, w, h, 12);
    g.fill();
    g.stroke();
    // zoomed patch of floor around the line: 1 m across
    const px = x0 + 12;
    const py = y0 + 30;
    const pw = w - 24;
    const ph = h - 44;
    g.fillStyle = COURT_GREEN;
    g.fillRect(px, py, pw, ph);
    const cmToPx = pw / 60; // 60 cm across
    const lineX = px + pw / 2;
    g.fillStyle = '#FFFFFF';
    g.fillRect(lineX - 2 * cmToPx, py, 4 * cmToPx, ph);
    const inside = r.verdict === 'in';
    const marginCm = (r.margin ?? 0) * 100;
    // inside the court is drawn to the left of the line
    const markX = Math.max(px + 8, Math.min(px + pw - 8, lineX + marginCm * cmToPx));
    const grow = Math.min(1, (r.pos / r.frames.length - 0.55) / 0.2);
    g.fillStyle = inside ? 'rgba(52,211,153,0.9)' : 'rgba(255,107,107,0.9)';
    g.beginPath();
    g.ellipse(markX, py + ph / 2, 3.5 * cmToPx * grow + 2, 2.5 * cmToPx * grow + 2, 0, 0, Math.PI * 2);
    g.fill();
    g.font = '800 14px "Bricolage Grotesque", system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillStyle = '#5EEAD4';
    g.fillText('HAWK-EYE', x0 + 12, y0 + 20);
    g.textAlign = 'right';
    g.fillStyle = inside ? '#34D399' : '#FF6B6B';
    const mm = Math.abs(Math.round(marginCm * 10));
    g.fillText(`${inside ? 'IN' : 'OUT'} · ${mm} mm`, x0 + w - 12, y0 + 20);
  }
}
