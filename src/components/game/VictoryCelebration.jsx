import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { playVictoryMusic } from '../../game/celebrate';

// Full-screen, click-through fireworks + confetti overlay shown when the player wins.

const COLORS = ['#FBBF24', '#FDE68A', '#10B981', '#34D399', '#38BDF8', '#7DD3FC', '#F472B6', '#FB923C'];
const MAX_PARTICLES = 600;
const SHOW_MS = 6000; // fireworks launch window
const FADE_MS = 900;

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

function runFireworks(canvas, reduced, onFinished) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const rockets = [];
  const sparks = []; // burst particles, trails, glitter, sparkles
  const confetti = [];
  const small = Math.min(w, h) < 600;
  const sparkBudget = reduced ? 60 : small ? 380 : 480;
  const confettiBudget = reduced ? 0 : small ? 70 : 110;

  if (!reduced) {
    for (let i = 0; i < confettiBudget; i++) {
      confetti.push({
        x: rand(0, w),
        y: rand(-h * 0.6, -10),
        vx: rand(-40, 40),
        vy: rand(80, 200),
        rot: rand(0, Math.PI * 2),
        vr: rand(-8, 8),
        flip: rand(0, Math.PI * 2),
        vf: rand(4, 10),
        size: rand(6, 11),
        color: pick(COLORS),
        born: rand(0, 1200), // staggered drop within first ~1.2 s
      });
    }
  }

  const launch = () => {
    rockets.push({
      x: rand(w * 0.15, w * 0.85),
      y: h + 10,
      vx: rand(-40, 40),
      vy: -rand(h * 0.95, h * 1.25),
      targetY: rand(h * 0.12, h * 0.42),
      color: pick(COLORS),
      trailT: 0,
    });
  };

  const burst = (x, y, color) => {
    const room = sparkBudget - sparks.length;
    if (room <= 10) return;
    const n = Math.min(room, small ? 55 : 75);
    const second = Math.random() < 0.45 ? pick(COLORS) : color;
    const speed = rand(140, 240) * (small ? 0.8 : 1);
    for (let i = 0; i < n; i++) {
      // roughly spherical: random direction, speed biased to the shell
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + 0.65 * Math.sqrt(Math.random()));
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0,
        max: rand(1.1, 1.8),
        color: i % 2 ? color : second,
        size: rand(2.2, 3.4),
        glitter: Math.random() < 0.3,
        drag: 0.985,
        g: 90,
      });
    }
    // white flash core
    sparks.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.18, color: '#FFFFFF', size: 18, flash: true, drag: 1, g: 0 });
  };

  const sparkle = () => {
    if (sparks.length >= sparkBudget) return;
    sparks.push({
      x: rand(w * 0.1, w * 0.9),
      y: rand(h * 0.1, h * 0.6),
      vx: rand(-6, 6),
      vy: rand(-12, -4),
      life: 0,
      max: rand(1.8, 2.8),
      color: pick(COLORS),
      size: rand(2.5, 4),
      star: true,
      drag: 1,
      g: 0,
    });
  };

  let raf = 0;
  let start = 0;
  let last = 0;
  let nextLaunch = 0;
  let nextSparkle = 0;
  let finished = false;

  const drawStar = (x, y, r) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r * 2);
    ctx.lineTo(x + r * 0.45, y - r * 0.45);
    ctx.lineTo(x + r * 2, y);
    ctx.lineTo(x + r * 0.45, y + r * 0.45);
    ctx.lineTo(x, y + r * 2);
    ctx.lineTo(x - r * 0.45, y + r * 0.45);
    ctx.lineTo(x - r * 2, y);
    ctx.lineTo(x - r * 0.45, y - r * 0.45);
    ctx.closePath();
    ctx.fill();
  };

  const frame = (now) => {
    if (!start) {
      start = now;
      last = now;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now - start;

    // spawn
    if (t < SHOW_MS) {
      if (reduced) {
        if (t >= nextSparkle) {
          sparkle();
          nextSparkle = t + 350;
        }
      } else if (t >= nextLaunch) {
        launch();
        if (t < 1200 && Math.random() < 0.6) launch(); // opening salvo
        nextLaunch = t + rand(280, 620);
      }
    }

    ctx.clearRect(0, 0, w, h);
    const fade = t > SHOW_MS ? Math.max(0, 1 - (t - SHOW_MS) / FADE_MS) : 1;
    ctx.globalAlpha = fade;
    ctx.globalCompositeOperation = 'lighter';

    // rockets
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy += 260 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.trailT += dt;
      if (r.trailT > 0.016 && sparks.length < MAX_PARTICLES) {
        r.trailT = 0;
        sparks.push({
          x: r.x + rand(-1, 1),
          y: r.y + rand(0, 3),
          vx: rand(-10, 10),
          vy: rand(10, 40),
          life: 0,
          max: rand(0.3, 0.55),
          color: '#FDE68A',
          size: rand(1, 1.8),
          drag: 0.96,
          g: 40,
        });
      }
      ctx.fillStyle = '#FFF7D6';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      if (r.y <= r.targetY || r.vy >= -20) {
        burst(r.x, r.y, r.color);
        rockets.splice(i, 1);
      }
    }

    // sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dt;
      if (p.life >= p.max) {
        sparks[i] = sparks[sparks.length - 1];
        sparks.pop();
        continue;
      }
      const k = Math.pow(p.drag, dt * 60);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const lifeLeft = 1 - p.life / p.max;
      let a = lifeLeft;
      if (p.glitter && p.life > p.max * 0.45) a *= Math.random() < 0.5 ? 1 : 0.15; // crackle
      if (p.star) a = Math.sin(Math.PI * (p.life / p.max));
      ctx.globalAlpha = fade * Math.max(0, a);
      ctx.fillStyle = p.color;
      if (p.flash) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - p.size * 2, p.y - p.size * 2, p.size * 4, p.size * 4);
      } else if (p.star) {
        drawStar(p.x, p.y, p.size);
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * (0.6 + lifeLeft * 0.8));
      }
    }

    // confetti (normal blending, first ~3 s then they fall away)
    ctx.globalCompositeOperation = 'source-over';
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      if (t < c.born) continue;
      c.vx += Math.sin(t / 400 + c.flip) * 12 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      c.flip += c.vf * dt;
      if (c.y > h + 20) {
        confetti.splice(i, 1);
        continue;
      }
      const confettiFade = t > 3000 ? Math.max(0, 1 - (t - 3000) / 1500) : 1;
      ctx.globalAlpha = fade * confettiFade;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(1, Math.cos(c.flip));
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (t >= SHOW_MS + FADE_MS) {
      ctx.clearRect(0, 0, w, h);
      if (!finished) {
        finished = true;
        onFinished();
      }
      return;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    rockets.length = 0;
    sparks.length = 0;
    confetti.length = 0;
  };
}

export default function VictoryCelebration({ active, muted = false, onDone }) {
  const canvasRef = useRef(null);
  const onDoneRef = useRef(onDone);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  // Mount the canvas while active; hide again when the show finishes.
  useEffect(() => {
    setVisible(!!active);
  }, [active]);

  // Music: starts on activation, stopped when inactive/unmounted (or muted mid-way).
  useEffect(() => {
    if (!active || muted) return undefined;
    const stop = playVictoryMusic({ muted });
    return stop;
  }, [active, muted]);

  // Fireworks
  useEffect(() => {
    if (!visible) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const reduced =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return runFireworks(canvas, reduced, () => {
      setVisible(false);
      if (onDoneRef.current) onDoneRef.current();
    });
  }, [visible]);

  if (!visible || typeof document === 'undefined') return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 85,
      }}
    />,
    document.body,
  );
}
