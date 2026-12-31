const TRACKS = {
  menu: { bpm: 78, roots: [146.83, 116.54, 130.81, 110.0], arp: [1, 1.5, 1.78, 2, 1.5, 1.19], calm: true },
  sanctuary: { bpm: 84, roots: [146.83, 130.81, 116.54, 138.59], arp: [1, 1.19, 1.5, 2, 1.78, 1.5], calm: true },
  rest: { bpm: 74, roots: [130.81, 116.54, 146.83, 98.0], arp: [1, 1.5, 1.78, 1.5], calm: true },
  combat: { bpm: 118, roots: [110.0, 110.0, 130.81, 98.0], arp: [1, 1.5, 1.19, 1.78, 1.5, 2.0] },
  abyss: { bpm: 120, roots: [110.0, 103.83, 130.81, 98.0], arp: [1, 1.33, 1.5, 1.89, 1.5, 1.19] },
  necropolis: { bpm: 112, roots: [98.0, 116.54, 103.83, 92.5], arp: [1, 1.19, 1.5, 1.78, 1.5, 2.0] },
  citadel: { bpm: 126, roots: [130.81, 146.83, 123.47, 110.0], arp: [1, 1.5, 1.78, 2.0, 1.5, 1.33] },
  summit: { bpm: 132, roots: [146.83, 164.81, 130.81, 116.54], arp: [1, 1.5, 2.0, 1.78, 1.5, 1.19] },
  eclipse: { bpm: 142, roots: [110.0, 116.54, 138.59, 103.83], arp: [1, 1.26, 1.5, 2.0, 1.89, 1.5], heavy: true },
  boss: { bpm: 138, roots: [98.0, 103.83, 116.54, 92.5], arp: [1, 1.33, 1.5, 2, 1.78, 1.5], heavy: true }
};

/**
 * Motor Web Audio con secuenciador lookahead preciso por `AudioContext.currentTime`,
 * escalas diferenciadas por bioma, reactividad dinámica al Estilo/Peligro y reverb de catedral.
 */
export class AudioEngine {
  constructor(settings = {}) {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.reverbSend = null;
    this.pauseFilter = null;
    this.noiseBuffer = null;

    this.masterVol = settings.masterVol ?? 0.75;
    this.musicVol = settings.musicVol ?? 0.45;
    this.sfxVol = settings.sfxVol ?? 0.7;

    this.track = null;
    this.stepIndex = 0;
    this.nextNoteTime = 0;
    this.paused = false;
    this.intensity = 0;
  }

  setIntensity(val) {
    const v = Number(val);
    this.intensity = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  }

  init() {
    if (this.ctx || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVol;
      this.masterGain.connect(this.ctx.destination);

      this.pauseFilter = this.ctx.createBiquadFilter();
      this.pauseFilter.type = 'lowpass';
      this.pauseFilter.frequency.value = 18000;
      this.pauseFilter.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.musicGain.connect(this.pauseFilter);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;
      this.sfxGain.connect(this.masterGain);

      this.createNoiseBuffer();
      this.createCaveReverb();
    } catch {
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.pauseFilter = null;
      this.reverbSend = null;
      this.noiseBuffer = null;
    }
  }

  resume() {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  createNoiseBuffer() {
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  createCaveReverb() {
    const sr = this.ctx.sampleRate;
    const dur = 1.4;
    const len = Math.floor(sr * dur);
    const impulse = this.ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
      }
    }
    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.24;
    convolver.connect(wet);
    wet.connect(this.pauseFilter);
    this.reverbSend = convolver;
  }

  applyVolumes(master, music, sfx) {
    this.masterVol = Number.isFinite(master) ? Math.max(0, Math.min(1, master)) : this.masterVol;
    this.musicVol = Number.isFinite(music) ? Math.max(0, Math.min(1, music)) : this.musicVol;
    this.sfxVol = Number.isFinite(sfx) ? Math.max(0, Math.min(1, sfx)) : this.sfxVol;
    if (!this.ctx || this.ctx.state === 'closed') return;
    try {
      this.masterGain?.gain.setTargetAtTime(this.masterVol, this.ctx.currentTime, 0.04);
      this.musicGain?.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.04);
      this.sfxGain?.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.04);
    } catch {}
  }

  setPaused(isPaused) {
    this.paused = Boolean(isPaused);
    if (!this.ctx || this.ctx.state === 'closed' || !this.pauseFilter) return;
    try {
      this.pauseFilter.frequency.setTargetAtTime(this.paused ? 620 : 18000, this.ctx.currentTime, 0.08);
    } catch {}
  }

  setTrack(name) {
    if (this.track === name) return;
    this.track = name;
    this.stepIndex = 0;
    if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.05;
  }

  /** Llamado una vez por frame para programar notas lookahead exactas. */
  update() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.track) return;
    const tr = TRACKS[this.track];
    if (!tr) return;

    const stepDur = 60 / tr.bpm / 2; // corcheas
    const horizon = this.ctx.currentTime + 0.14;
    if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
    }

    while (this.nextNoteTime < horizon) {
      this.scheduleStep(tr, this.stepIndex, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.stepIndex++;
    }
  }

  scheduleStep(tr, idx, t, stepDur) {
    const bar = Math.floor(idx / 8) % tr.roots.length;
    const beat = idx % 8;
    const root = tr.roots[bar];

    // Bajo profundo en cada compás y pulso 4
    if (beat === 0 || (this.track !== 'menu' && beat === 4)) {
      this.playMusicTone(t, root * 0.5, stepDur * 3.4, 'sawtooth', 0.16, 260);
    }

    // Arpegio gótico modal
    const mult = tr.arp[idx % tr.arp.length];
    this.playMusicTone(t, root * mult, stepDur * 1.4, 'triangle', 0.08, 1200, true);

    // Percusión pesada en combate, biomas activos y jefe (intensidad dinámica)
    if (!tr.calm && !this.paused) {
      if (beat === 0 || (tr.heavy && (beat === 3 || beat === 6)) || (this.intensity >= 0.5 && beat === 2)) {
        this.playDrum(t, tr.heavy ? 95 : 88, 0.16, 0.22 + this.intensity * 0.06);
      }
      if (beat === 4 || (this.intensity >= 0.75 && beat === 6)) {
        this.playSnare(t, 0.1 + this.intensity * 0.05);
      }
    }
    // Destello armónico en Ciudadela, Jefes e intensidad alta (inspiración órgano Castlevania)
    if ((this.track === 'citadel' || this.track === 'necropolis' || tr.heavy || this.intensity >= 0.65) && !tr.calm && !this.paused && beat % 2 === 1) {
      this.playMusicTone(t, root * mult * 2, stepDur * 0.85, 'triangle', 0.042, 1800, true);
    }
  }

  playMusicTone(t, freq, dur, type, gainVal, cutoff, sendReverb = false) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.musicGain) return;
    const safeDur = Math.max(0.04, dur || 0.1);
    const safeFreq = Math.max(20, freq || 110);
    const safeGain = Math.max(0.0002, gainVal || 0.05);
    const startT = Math.max(this.ctx.currentTime, t);
    try {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(safeFreq, startT);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(40, cutoff || 800), startT);
      g.gain.setValueAtTime(0.0001, startT);
      g.gain.linearRampToValueAtTime(safeGain, startT + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, startT + safeDur);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      if (sendReverb && this.reverbSend) g.connect(this.reverbSend);
      osc.start(startT);
      osc.stop(startT + safeDur + 0.02);
    } catch {}
  }

  playDrum(t, startFreq, dur, amp) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.musicGain) return;
    const safeDur = Math.max(0.04, dur || 0.16);
    const startT = Math.max(this.ctx.currentTime, t);
    try {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(Math.max(36, startFreq || 95), startT);
      osc.frequency.exponentialRampToValueAtTime(34, startT + safeDur);
      g.gain.setValueAtTime(Math.max(0.0002, amp || 0.2), startT);
      g.gain.exponentialRampToValueAtTime(0.0001, startT + safeDur);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(startT);
      osc.stop(startT + safeDur + 0.02);
    } catch {}
  }

  playSnare(t, amp) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer || !this.musicGain) return;
    const startT = Math.max(this.ctx.currentTime, t);
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0002, amp || 0.1), startT);
      g.gain.exponentialRampToValueAtTime(0.0001, startT + 0.09);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(startT);
      src.stop(startT + 0.1);
    } catch {}
  }

  // ─── SFX DE COMBATE Y MOVIMIENTO ───
  playSwing(combo = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer || !this.sfxGain) return;
    try {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const baseF = Math.max(120, 850 + combo * 240);
      filter.frequency.setValueAtTime(baseF * 1.4, t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, baseF * 0.45), t + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.14);
    } catch {}
  }

  playHit(isCrit = false, streak = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pitchBoost = Math.min(1.4, 1 + Math.max(0, streak) * 0.035);
    this.playSfxOsc(t, (isCrit ? 170 : 125) * pitchBoost, 42, 0.11, 'triangle', isCrit ? 0.38 : 0.28);
    this.playSfxOsc(t, (isCrit ? 980 : 620) * pitchBoost, 220, 0.08, 'sawtooth', 0.14);
  }

  playParry() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 740, 740, 0.34, 'triangle', 0.3, true);
    this.playSfxOsc(t, 1108.7, 1108.7, 0.38, 'sine', 0.24, true);
    this.playSfxOsc(t, 1480, 1475, 0.28, 'sine', 0.16, true);
  }

  playJump() {
    if (!this.ctx) return;
    this.playSfxOsc(this.ctx.currentTime, 160, 340, 0.09, 'sine', 0.14);
  }

  playDash() {
    if (!this.ctx) return;
    this.playSwing(3);
  }

  playArcane() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 520, 190, 0.22, 'sawtooth', 0.2, true);
  }

  playHeal() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 330, 660, 0.28, 'sine', 0.22, true);
  }

  playPickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 680, 1020, 0.08, 'triangle', 0.14);
  }

  playHurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 190, 65, 0.18, 'sawtooth', 0.3);
  }

  playBell() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 392, 390, 0.65, 'triangle', 0.28, true);
    this.playSfxOsc(t, 587.3, 585, 0.55, 'sine', 0.22, true);
    this.playSfxOsc(t, 784, 780, 0.45, 'sine', 0.14, true);
  }

  playExecute() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 140, 38, 0.28, 'sawtooth', 0.38, true);
    this.playSfxOsc(t, 1240, 420, 0.18, 'triangle', 0.26, true);
  }

  playBackdash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 440, 180, 0.11, 'sine', 0.14);
  }

  playShockwave() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 150, 36, 0.26, 'triangle', 0.34, true);
    this.playSfxOsc(t, 310, 88, 0.18, 'sawtooth', 0.18);
  }

  playWeaponArt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 220, 62, 0.28, 'sawtooth', 0.32, true);
    this.playSfxOsc(t, 880, 440, 0.22, 'triangle', 0.22, true);
  }

  playChrono() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 920, 230, 0.42, 'sine', 0.26, true);
    this.playSfxOsc(t, 640, 320, 0.36, 'triangle', 0.18, true);
  }

  playStep() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 95 + Math.random() * 22, 52, 0.038, 'triangle', 0.045);
  }

  playLand() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 125, 48, 0.08, 'sine', 0.12);
  }

  playForge() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 520, 515, 0.18, 'triangle', 0.24, true);
    this.playSfxOsc(t, 1046, 1040, 0.24, 'sine', 0.18, true);
  }

  playReroll() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 380, 620, 0.11, 'triangle', 0.16);
    this.playSfxOsc(t + 0.06, 560, 880, 0.12, 'sine', 0.15);
  }

  playFanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.playSfxOsc(t, 523.25, 523.25, 0.18, 'triangle', 0.2, true);
    this.playSfxOsc(t + 0.09, 659.25, 659.25, 0.2, 'triangle', 0.2, true);
    this.playSfxOsc(t + 0.18, 783.99, 783.99, 0.32, 'sine', 0.22, true);
  }

  playSfxOsc(t, fStart, fEnd, dur, type, amp, withReverb = false) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const safeDur = Math.max(0.025, dur || 0.08);
    const startT = Math.max(this.ctx.currentTime, t);
    try {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, fStart || 220), startT);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd || 110), startT + safeDur);
      g.gain.setValueAtTime(Math.max(0.0002, amp || 0.1), startT);
      g.gain.exponentialRampToValueAtTime(0.0001, startT + safeDur);
      osc.connect(g);
      g.connect(this.sfxGain);
      if (withReverb && this.reverbSend) g.connect(this.reverbSend);
      osc.start(startT);
      osc.stop(startT + safeDur + 0.02);
    } catch {}
  }
}
