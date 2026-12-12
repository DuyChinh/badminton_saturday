// Synthesised arena audio: no sound files to load, so it works offline and on first play.

const NUM = ['love', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty one', 'twenty two', 'twenty three', 'twenty four', 'twenty five', 'twenty six', 'twenty seven', 'twenty eight', 'twenty nine', 'thirty'];

export class ArenaAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.muted = localStorage.getItem('game_muted') === '1';
    this.voice = localStorage.getItem('game_voice') !== '0';
    this.noiseBuf = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startCrowd();
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('game_muted', m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
    if (m && window.speechSynthesis) window.speechSynthesis.cancel();
  }

  setVoice(v) {
    this.voice = v;
    localStorage.setItem('game_voice', v ? '1' : '0');
  }

  noise(dur, filterType, freq, q, gain, attack = 0.002, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true; // long cheers outlast the 2 s noise buffer
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const gn = this.ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(gain, t + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gn).connect(this.master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  tone(freq, dur, gain, type = 'sine', endFreq = null, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const gn = this.ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  hit(shot, perfect) {
    const strong = shot === 'smash' || shot === 'jumpSmash' || shot === 'kill';
    const soft = shot === 'drop' || shot === 'net' || shot === 'block' || shot === 'serveShort';
    this.noise(strong ? 0.09 : 0.05, 'bandpass', strong ? 2400 : 3200, 1.1, strong ? 0.9 : soft ? 0.25 : 0.5);
    this.tone(strong ? 700 : soft ? 1400 : 1000, 0.05, strong ? 0.35 : 0.18, 'triangle', strong ? 300 : 700);
    if (strong) this.noise(0.14, 'lowpass', 220, 0.7, 0.7);
    if (perfect) this.tone(1760, 0.18, 0.08, 'sine', 2350, 0.02);
  }

  swing() {
    this.noise(0.12, 'bandpass', 900, 0.6, 0.06, 0.04);
  }

  land() {
    this.noise(0.08, 'lowpass', 500, 0.8, 0.35);
  }

  net() {
    this.noise(0.22, 'bandpass', 700, 2, 0.3);
  }

  cheer(intensity = 0.6) {
    if (!this.ctx) return;
    const dur = 1.2 + intensity * 1.6;
    this.noise(dur, 'bandpass', 1100, 0.5, 0.25 + intensity * 0.35, 0.15);
    this.noise(dur * 0.8, 'bandpass', 2300, 0.8, 0.08 + intensity * 0.15, 0.1);
    for (let i = 0; i < 3 + intensity * 6; i++) this.noise(0.05, 'highpass', 2500, 0.7, 0.12, 0.002, Math.random() * dur * 0.6);
  }

  groan() {
    this.tone(320, 0.6, 0.06, 'sawtooth', 180);
    this.noise(0.7, 'lowpass', 600, 0.6, 0.18, 0.1);
  }

  whistle() {
    this.tone(2900, 0.32, 0.12, 'sine', 2750);
    this.tone(3020, 0.32, 0.06, 'sine', 2900);
  }

  countdownBeep(final) {
    this.tone(final ? 1320 : 880, final ? 0.35 : 0.12, 0.18, 'square');
  }

  startCrowd() {
    if (!this.ctx || this.crowdGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 650;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.03;
    src.connect(f).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  setTension(x) {
    if (!this.crowdGain || !this.ctx) return;
    this.crowdGain.gain.setTargetAtTime(0.025 + Math.min(1, x) * 0.11, this.ctx.currentTime, 0.4);
  }

  // Umpire calls in English, as at a real BWF event.
  say(text) {
    if (this.muted || !this.voice || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB';
      u.rate = 1.02;
      u.pitch = 0.95;
      u.volume = 0.9;
      window.speechSynthesis.speak(u);
    } catch {
      /* speech is optional */
    }
  }

  callScore(serverPts, receiverPts, extra) {
    const a = NUM[serverPts] ?? String(serverPts);
    const b = NUM[receiverPts] ?? String(receiverPts);
    const base = serverPts === receiverPts ? `${a} all` : `${a}, ${b}`;
    this.say(extra ? `${extra}. ${base}` : base);
  }

  dispose() {
    try {
      window.speechSynthesis?.cancel();
      this.ctx?.close();
    } catch {
      /* ignore */
    }
    this.ctx = null;
  }
}
