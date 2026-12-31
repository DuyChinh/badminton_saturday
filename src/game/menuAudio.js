// Lobby, VS, defeat and award-ceremony music plus button sounds, synthesised with Web Audio (no files to load).
// Browsers only allow sound after a user gesture, so nothing starts before the first tap or key.

const eighth = (bpm) => 60 / bpm / 2; // seconds per eighth note
const STEP = eighth(104);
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

// VS screen: D minor pulse with drums that builds up over the first bars
const VS_STEP = eighth(132);
const VS_BASS = [73.42, 73.42, 58.27, 65.41]; // D D Bb C
const VS_CHORDS = [
  [293.66, 349.23, 440],
  [293.66, 349.23, 440],
  [233.08, 293.66, 349.23],
  [261.63, 329.63, 392],
];
const VS_RIFF = [587.33, 0, 0, 698.46, 0, 0, 659.25, 0, 587.33, 0, 0, 440, 0, 523.25, 587.33, 0];

// Defeat: one gentle falling phrase in A minor that ends on a warm F major
const LOSS_STEP = eighth(76);
const LOSS_CHORDS = [
  [110, 220, 261.63, 329.63],
  [98, 196, 246.94, 293.66],
  [87.31, 174.61, 220, 261.63],
];
const LOSS_MELODY = [659.25, 0, 587.33, 523.25, 0, 493.88, 440, 0, 587.33, 0, 523.25, 493.88, 0, 440, 392, 0, 523.25, 0, 440, 0, 523.25, 0, 0, 0];

// Award ceremony: slow processional in D major; the full brass joins when the cup is raised
const AWARD_STEP = eighth(88);
const AWARD_CHORDS = [
  [146.83, 293.66, 369.99, 440],
  [110, 277.18, 329.63, 440],
  [123.47, 293.66, 369.99, 493.88],
  [98, 293.66, 392, 493.88],
];
const AWARD_MELODY = [
  587.33, 0, 0, 587.33, 739.99, 0, 880, 0,
  880, 0, 0, 739.99, 659.25, 0, 0, 0,
  739.99, 0, 0, 739.99, 880, 0, 987.77, 0,
  987.77, 0, 880, 739.99, 783.99, 0, 880, 0,
];

const TRACKS = {
  lobby: { step: STEP, length: 64, vol: 0.16, play: 'playStep' },
  vs: { step: VS_STEP, length: 64, vol: 0.2, play: 'playVs' },
  defeat: { step: LOSS_STEP, length: 24, vol: 0.2, play: 'playDefeat', once: true },
  awards: { step: AWARD_STEP, length: 32, vol: 0.17, play: 'playAwards' },
};

class MenuAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('game_muted') === '1';
    this.wantMusic = false;
    this.scene = null; // a screen with its own music, replaces the lobby loop while open
    this.climax = false;
    this.track = null;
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
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
    this.refresh();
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
    this.refresh();
  }

  // Music for one screen: 'vs', 'defeat' or 'awards'. Returns a function that ends it.
  playScene(name) {
    this.scene = name;
    this.climax = false;
    this.refresh();
    return () => {
      if (this.scene !== name) return;
      this.scene = null;
      this.refresh();
    };
  }

  setClimax(on) {
    if (on && !this.climax) this.step = 0; // start the loud part on a downbeat
    this.climax = on;
  }

  refresh() {
    if (!this.ctx) return;
    const want = this.scene || (this.wantMusic ? 'lobby' : null);
    if (want === this.track) return;
    this.stopLoop();
    if (want) this.startLoop(want);
  }

  startLoop(name) {
    const t = this.ctx.currentTime;
    this.track = name;
    this.nextT = t + 0.1;
    this.step = 0;
    this.count = 0;
    this.music = this.ctx.createGain();
    this.music.gain.value = 0;
    this.music.gain.setTargetAtTime(TRACKS[name].vol, t, name === 'lobby' ? 0.6 : 0.12);
    this.music.connect(this.master);
    this.timer = setInterval(() => this.schedule(), 120);
  }

  stopLoop() {
    clearInterval(this.timer);
    this.timer = null;
    this.track = null;
    const old = this.music;
    if (!old) return;
    this.music = null;
    old.gain.cancelScheduledValues(this.ctx.currentTime);
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    setTimeout(() => old.disconnect(), 1500);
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
    const track = TRACKS[this.track];
    while (this.nextT < this.ctx.currentTime + 0.4) {
      if (track.once && this.count >= track.length) {
        clearInterval(this.timer); // the last notes ring out; the track stays current until the screen closes
        return;
      }
      if (!this.muted) this[track.play](this.step, this.nextT, this.count);
      this.step = (this.step + 1) % track.length;
      this.count += 1;
      this.nextT += track.step;
    }
  }

  playVs(i, t, count) {
    const bar = Math.floor(i / 8) % 4;
    const beat = i % 8;
    const build = Math.min(1, 0.45 + count / 58); // full strength after about 7 seconds
    const root = VS_BASS[bar];
    this.note(root * (beat % 4 === 3 ? 2 : 1), t, VS_STEP * 0.9, 0.3 * build, 'triangle', 0.006);
    if (beat === 0 || beat === 3 || beat === 6) this.note(130, t, 0.2, 0.6 * build, 'sine', 0.002, 42);
    if (beat === 4) this.note(210, t, 0.12, 0.3 * build, 'triangle', 0.002, 90);
    if (beat === 0) VS_CHORDS[bar].forEach((f) => this.note(f, t, VS_STEP * 7.5, 0.08 * build, 'triangle', 0.2));
    if (count >= 16 && VS_RIFF[i % 16]) this.note(VS_RIFF[i % 16], t, VS_STEP * 1.5, 0.13 * build, 'triangle');
    // drum roll into every eighth bar
    if (i >= 56) {
      const g = 0.16 + (i - 56) * 0.035;
      this.note(180, t, 0.07, g, 'triangle', 0.002, 95);
      this.note(180, t + VS_STEP / 2, 0.07, g, 'triangle', 0.002, 95);
    }
  }

  playDefeat(i, t) {
    if (i % 8 === 0) {
      const last = i === 16;
      LOSS_CHORDS[i / 8].forEach((f) => this.note(f, t, LOSS_STEP * (last ? 12 : 8), 0.13, 'sine', 0.12));
    }
    if (LOSS_MELODY[i]) this.note(LOSS_MELODY[i], t, LOSS_STEP * (i === 20 ? 7 : 2.2), 0.24, 'triangle', 0.02);
  }

  playAwards(i, t) {
    const chord = AWARD_CHORDS[Math.floor(i / 8)];
    const beat = i % 8;
    const big = this.climax;
    if (beat === 0) {
      chord.forEach((f) => this.note(f, t, AWARD_STEP * 8, 0.12, 'triangle', 0.1));
      this.note(chord[0] / 2, t, AWARD_STEP * 7, 0.26, 'sine', 0.03);
    }
    if (beat === 0 || beat === 4 || (big && beat >= 6)) this.note(110, t, 0.3, big ? 0.55 : 0.3, 'sine', 0.003, 55);
    const m = AWARD_MELODY[i];
    if (!m) return;
    this.note(m, t, AWARD_STEP * 1.9, big ? 0.2 : 0.15, 'triangle', 0.02);
    if (big) {
      this.note(m / 2, t, AWARD_STEP * 1.8, 0.05, 'sawtooth', 0.03);
      this.note(m * 2, t, AWARD_STEP * 1.4, 0.06, 'sine', 0.01);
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
