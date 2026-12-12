// Victory music: reuses the reward/prize-spin celebration tracks (see PrizePopup.jsx),
// falling back to a short synthesised Web Audio fanfare if the file cannot play.

const TRACKS = ['/happy01.mp3', '/happy02.mp3'];
const VOLUME = 0.85;

function synthFanfare() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return () => {};
  let ctx;
  try {
    ctx = new AC();
  } catch {
    return () => {};
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  const t0 = ctx.currentTime + 0.05;

  const brass = (freqs, start, dur, gain = 0.16) => {
    freqs.forEach((f) => {
      [-4, 4].forEach((det) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(600, t0 + start);
        lp.frequency.linearRampToValueAtTime(2600, t0 + start + 0.08);
        lp.frequency.linearRampToValueAtTime(1400, t0 + start + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0 + start);
        g.gain.exponentialRampToValueAtTime(gain / freqs.length, t0 + start + 0.04);
        g.gain.setValueAtTime(gain / freqs.length, t0 + start + dur * 0.7);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
        o.connect(lp).connect(g).connect(master);
        o.start(t0 + start);
        o.stop(t0 + start + dur + 0.05);
      });
    });
  };

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  const drum = (start, kind) => {
    const t = t0 + start;
    if (kind === 'kick' || kind === 'boom') {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(kind === 'boom' ? 120 : 150, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.7, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'boom' ? 0.6 : 0.3));
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.7);
    }
    if (kind === 'snare' || kind === 'boom') {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      s.connect(hp).connect(g).connect(master);
      s.start(t);
    }
  };

  const bell = (f, start) => {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0 + start);
    g.gain.exponentialRampToValueAtTime(0.08, t0 + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + 0.5);
    o.connect(g).connect(master);
    o.start(t0 + start);
    o.stop(t0 + start + 0.55);
  };

  // C major fanfare: da-da-da DAAA, then F, G, big C.
  const C = [261.63, 329.63, 392.0];
  const F = [349.23, 440.0, 523.25];
  const G = [392.0, 493.88, 587.33];
  const C2 = [523.25, 659.25, 783.99];
  brass(C, 0, 0.16);
  brass(C, 0.2, 0.16);
  brass(C, 0.4, 0.16);
  brass(C2, 0.6, 0.7, 0.2);
  brass(F, 1.35, 0.4);
  brass(G, 1.8, 0.4);
  brass([...C, ...C2], 2.25, 1.4, 0.24);
  [0, 0.2, 0.4].forEach((s) => drum(s, 'snare'));
  drum(0.6, 'boom');
  drum(1.35, 'kick');
  drum(1.8, 'kick');
  drum(2.25, 'boom');
  [1046.5, 1318.5, 1568, 2093, 1568, 2093, 2637, 3136].forEach((f, i) => bell(f, 2.3 + i * 0.09));

  let closed = false;
  const timer = setTimeout(() => stop(), 4200);
  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    try {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    } catch {
      /* ignore */
    }
    setTimeout(() => ctx.close().catch(() => {}), 200);
  }
  return stop;
}

/**
 * Play a short victory tune. Returns a stop() function (safe to call multiple times).
 * Does nothing when muted.
 */
export function playVictoryMusic({ muted } = {}) {
  if (muted || typeof window === 'undefined') return () => {};

  let stopped = false;
  let stopSynth = null;
  let fadeTimer = null;
  let audio = null;

  const fallback = () => {
    if (stopped || stopSynth) return;
    try {
      stopSynth = synthFanfare();
    } catch {
      stopSynth = () => {};
    }
  };

  try {
    audio = new Audio(TRACKS[Math.floor(Math.random() * TRACKS.length)]);
    audio.volume = VOLUME;
    audio.addEventListener('error', fallback, { once: true });
    const p = audio.play();
    if (p && typeof p.catch === 'function') p.catch(fallback);
  } catch {
    fallback();
  }

  return function stop() {
    if (stopped) return;
    stopped = true;
    if (stopSynth) stopSynth();
    if (audio) {
      const a = audio;
      audio = null;
      a.removeEventListener('error', fallback);
      // short fade so cutting it off doesn't click
      let v = a.volume;
      fadeTimer = setInterval(() => {
        v -= 0.1;
        if (v <= 0) {
          clearInterval(fadeTimer);
          a.pause();
          a.removeAttribute('src');
          try {
            a.load();
          } catch {
            /* ignore */
          }
        } else {
          a.volume = v;
        }
      }, 30);
    }
  };
}
