// Lobby music and button sounds, synthesised with Web Audio (no files to load).
// Browsers only allow sound after a user gesture, so nothing starts before the first tap or key.

const BPM = 104;
const STEP = 60 / BPM / 2; // eighth notes
// Bright, relaxed loop: Fmaj7 - G - Em7 - Am7, two bars each
const CHORDS = [
  [174.61, 220, 261.63, 329.63],
  [196, 246.94, 293.66, 392],
  [164.81, 196, 246.94, 293.66],
  [220, 261.63, 329.63, 392],
];
const MELODY = [
  659.25, 0, 783.99, 0, 880, 783.99, 0, 659.25, 0, 0, 523.25, 0, 587.33, 0, 659.25, 0,
  587.33, 0, 783.99, 0, 987.77, 880, 0, 783.99, 0, 0, 587.33, 0, 659.25, 0, 587.33, 0,
  493.88, 0, 659.25, 0, 783.99, 0, 659.25, 587.33, 0, 0, 493.88, 0, 587.33, 0, 659.25, 0,
  880, 0, 783.99, 659.25, 0, 523.25, 0, 587.33, 659.25, 0, 0, 0, 0, 0, 0, 0,
];
const MUSIC_VOL = 0.16;

class MenuAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('game_muted') === '1';
    this.wantMusic = false;
    this.timer = null;
    this.step = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
      this.music = this.ctx.createGain();
      this.music.gain.value = 0;
      this.music.connect(this.master);
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
    if (this.wantMusic) this.startLoop();
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('game_muted', m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  // The match screen has its own speaker button, so re-read the shared setting on the way back.
  syncMuted() {
    const m = localStorage.getItem('game_muted') === '1';
    if (m !== this.muted) this.setMuted(m);
    return m;
  }

  setMusic(on) {
    this.wantMusic = on;
    if (!this.ctx) return;
    if (on) this.startLoop();
    else this.stopLoop();
  }

  startLoop() {
    if (this.timer || !this.ctx) return;
    this.nextT = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.music.gain.cancelScheduledValues(this.ctx.currentTime);
    this.music.gain.setTargetAtTime(MUSIC_VOL, this.ctx.currentTime, 0.6);
    this.timer = setInterval(() => this.schedule(), 120);
  }

  stopLoop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.music.gain.cancelScheduledValues(this.ctx.currentTime);
    this.music.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
  }

  pauseForHidden(hidden) {
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }

  schedule() {
    if (this.ctx.state !== 'running') return;
    // after a stall (slow device) continue from now instead of replaying missed notes at once
    if (this.nextT < this.ctx.currentTime) this.nextT = this.ctx.currentTime + 0.05;
    while (this.nextT < this.ctx.currentTime + 0.4) {
      if (!this.muted) this.playStep(this.step, this.nextT);
      this.step = (this.step + 1) % 64;
      this.nextT += STEP;
    }
  }

  playStep(i, t) {
    const chord = CHORDS[Math.floor(i / 16)];
    const beat = i % 8;
    if (i % 16 === 0) chord.forEach((f) => this.note(f, t, STEP * 15, 0.1, 'sine', 0.5));
    if (beat === 0 || beat === 3 || beat === 6) this.note(chord[0] / 2, t, STEP * 1.6, 0.34, 'triangle');
    this.note(chord[[0, 2, 1, 3][i % 4]] * 2, t, STEP * 0.9, 0.05, 'triangle');
    if (MELODY[i]) this.note(MELODY[i], t, STEP * 1.8, 0.13, 'sine');
    if (beat === 0 || beat === 4) this.note(120, t, 0.14, 0.4, 'sine', 0.002, 46);
  }

  note(freq, t, dur, gain, type, attack = 0.01, endFreq = null, out = this.music) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.05));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + Math.max(dur, attack + 0.05) + 0.03);
  }

  sfx(notes) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    for (const [f, when, dur, gain, type, end] of notes) this.note(f, t + when, dur, gain, type, 0.004, end, this.master);
  }

  click() {
    this.sfx([[620, 0, 0.07, 0.13, 'triangle', 940]]);
  }

  coin() {
    this.sfx([[987.77, 0, 0.1, 0.16, 'triangle'], [1318.5, 0.08, 0.32, 0.18, 'triangle']]);
  }

  tick() {
    this.sfx([[1400, 0, 0.03, 0.05, 'triangle']]);
  }
}

export const menuAudio = new MenuAudio();
