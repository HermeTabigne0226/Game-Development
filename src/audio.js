// Lightweight Web Audio API retro RPG sound synthesizer

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volumeScale = 1.0;
    this._noiseBuf = null;
    this._activeVoices = 0;
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuf && this._noiseBuf.sampleRate === ctx.sampleRate) return this._noiseBuf;
    const len = ctx.sampleRate; // 1s reusable white noise buffer
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
    return buf;
  }

  setLevel(level) {
    const map = { off: 0, low: 0.45, med: 0.75, high: 1.0 };
    const scale = map[level] ?? 1.0;
    this.muted = scale === 0;
    this.volumeScale = scale;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, duration, type = "square", volume = 0.08, slideTo = null) {
    const ctx = this._ensureCtx();
    if (!ctx || this._activeVoices >= 16) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    this._activeVoices += 1;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(volume * this.volumeScale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      this._activeVoices = Math.max(0, this._activeVoices - 1);
      try { osc.disconnect(); gain.disconnect(); } catch {}
    };
    osc.start(now);
    osc.stop(now + duration);
  }

  step() { this.playTone(130, 0.04, "triangle", 0.04, 90); }
  slash() {
    const ctx = this._ensureCtx();
    if (!ctx || this._activeVoices >= 16) return;
    const now = ctx.currentTime;
    const dur = 0.13;
    this._activeVoices += 1;
    const noise = ctx.createBufferSource();
    noise.buffer = this._getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur);
    filter.Q.value = 1.4;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18 * this.volumeScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.onended = () => {
      this._activeVoices = Math.max(0, this._activeVoices - 1);
      try { noise.disconnect(); filter.disconnect(); nGain.disconnect(); } catch {}
    };
    noise.start(now, 0, dur);
    // Metallic blade slice
    this.playTone(620, 0.09, "sawtooth", 0.06, 170);
  }
  hit() { this.playTone(140, 0.12, "square", 0.1, 55); }
  dash() { this.playTone(260, 0.14, "triangle", 0.09, 620); }
  arrow() {
    this.playTone(540, 0.07, "triangle", 0.08, 220);
    this.playTone(920, 0.05, "sine", 0.04, 480);
  }
  magicOrb() {
    this.playTone(680, 0.11, "sine", 0.07, 410);
    this.playTone(1040, 0.08, "triangle", 0.04, 620);
  }
  smite() {
    this.playTone(660, 0.18, "sine", 0.09, 330);
    setTimeout(() => this.playTone(180, 0.18, "triangle", 0.1, 70), 60);
  }
  frost() {
    this.playTone(980, 0.16, "sine", 0.08, 420);
    this.playTone(1320, 0.12, "triangle", 0.05, 720);
  }
  frozen() {
    this.playTone(880, 0.14, "sine", 0.08, 1480);
    setTimeout(() => this.playTone(1320, 0.18, "triangle", 0.07, 1980), 40);
    setTimeout(() => this.playTone(1760, 0.12, "sine", 0.05, 2240), 85);
  }
  blizzard() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.85;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.sin((i / bufSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(2.2, now);
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + dur * 0.55);
    filter.frequency.exponentialRampToValueAtTime(1150, now + dur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.01, now);
    nGain.gain.linearRampToValueAtTime(0.16 * this.volumeScale, now + 0.14);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    this.playTone(1380, 0.24, "sine", 0.06, 880);
    setTimeout(() => this.playTone(1760, 0.2, "triangle", 0.045, 1120), 90);
  }
  blizzardTick() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.65;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.sin((i / bufSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(1.8, now);
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(1250, now + dur * 0.5);
    filter.frequency.exponentialRampToValueAtTime(620, now + dur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.005, now);
    nGain.gain.linearRampToValueAtTime(0.075 * this.volumeScale, now + 0.18);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    this.playTone(1520, 0.08, "triangle", 0.025, 1180);
  }
  iceShatter() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.16;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 2.2);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(2200, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18 * this.volumeScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    this.playTone(1960, 0.12, "triangle", 0.08, 740);
    setTimeout(() => this.playTone(1480, 0.14, "sine", 0.06, 520), 35);
  }
  nova() {
    this.playTone(330, 0.24, "sawtooth", 0.08, 165);
    this.playTone(495, 0.22, "sine", 0.07, 660);
  }
  gravityPull() {
    this.playTone(135, 0.28, "sine", 0.09, 55);
    this.playTone(220, 0.22, "triangle", 0.05, 85);
  }
  voidRift() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.45;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      const env = Math.sin((i / bufSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(3.0, now);
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16 * this.volumeScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    this.playTone(150, 0.36, "sawtooth", 0.08, 48);
    this.playTone(320, 0.28, "sine", 0.07, 92);
    setTimeout(() => this.playTone(240, 0.24, "triangle", 0.06, 65), 80);
  }
  ultLeap() { this.playTone(200, 0.35, "sine", 0.09, 680); }
  ultSlam() {
    this.playTone(95, 0.38, "sawtooth", 0.14, 32);
    this.playTone(160, 0.25, "square", 0.1, 45);
  }
  heavyImpact() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.24;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.8);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + dur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22 * this.volumeScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    this.playTone(88, 0.32, "sine", 0.16, 32);
    this.playTone(145, 0.18, "triangle", 0.1, 52);
  }
  shieldClang() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Short filtered metallic clack burst
    const bufLen = Math.floor(ctx.sampleRate * 0.055);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1450, now);
    bp.Q.value = 2.0;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24 * this.volumeScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // Heavy shield thud + tight hardened steel ring
    this.playTone(135, 0.085, "triangle", 0.19, 46);
    this.playTone(610, 0.14, "sine", 0.065, 510);
    this.playTone(915, 0.11, "triangle", 0.045, 760);
  }
  bossWarn() {
    this.playTone(110, 0.36, "sawtooth", 0.08, 165);
    setTimeout(() => this.playTone(165, 0.34, "triangle", 0.09, 220), 90);
  }
  flashbang() {
    this.playTone(95, 0.32, "triangle", 0.2, 42);
    this.playTone(2150, 0.45, "sine", 0.09, 1680);
    setTimeout(() => this.playTone(1480, 0.35, "sine", 0.06, 980), 60);
  }
  critHit() {
    this.playTone(920, 0.08, "triangle", 0.07, 1380);
  }
  windVolley() {
    this.playTone(460, 0.12, "triangle", 0.08, 220);
    setTimeout(() => this.playTone(640, 0.1, "sine", 0.06, 340), 45);
    setTimeout(() => this.playTone(760, 0.09, "triangle", 0.05, 420), 90);
  }
  pierceShot() {
    this.playTone(840, 0.14, "sawtooth", 0.07, 320);
    this.playTone(1260, 0.11, "sine", 0.06, 620);
  }
  spell() { this.playTone(520, 0.22, "sine", 0.09, 880); }
  heal() {
    this.playTone(440, 0.12, "sine", 0.07, 554);
    setTimeout(() => this.playTone(659, 0.18, "sine", 0.07, 880), 80);
  }
  loot() {
    this.playTone(587, 0.09, "triangle", 0.08);
    setTimeout(() => this.playTone(880, 0.15, "triangle", 0.08), 70);
  }
  levelUp() {
    [440, 554, 659, 880].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.14, "triangle", 0.09), i * 85);
    });
  }
  rallyHorn() {
    this.playTone(220, 0.18, "sawtooth", 0.06, 233);
    setTimeout(() => this.playTone(293.66, 0.18, "sawtooth", 0.065), 110);
    setTimeout(() => this.playTone(392, 0.32, "sawtooth", 0.075, 415), 220);
    setTimeout(() => this.playTone(196, 0.32, "triangle", 0.06), 220);
  }
  stairs() { this.playTone(220, 0.24, "sine", 0.08, 440); }
  playClip(src, volume = 0.55) {
    if (this.muted || typeof Audio === "undefined") return;
    try {
      if (!this._clipCache) this._clipCache = new Map();
      let pool = this._clipCache.get(src);
      if (!pool) {
        pool = [];
        this._clipCache.set(src, pool);
      }
      let audio = pool.find((a) => a.paused || a.ended);
      if (!audio && pool.length < 4) {
        audio = new Audio(src);
        pool.push(audio);
      } else if (!audio) {
        audio = pool[0];
      }
      audio.currentTime = 0;
      audio.volume = Math.max(0, Math.min(1, volume * this.volumeScale));
      audio.play().catch(() => {});
    } catch {}
  }
}

export const sfx = new SoundEngine();

const BGM_TRACKS = {
  town: "assets/audio/new audio/snes_shattered_crown_menu.ogg",
  explore: "assets/audio/new audio/snes-no-enemy.ogg",
  battle: "assets/audio/new audio/snes_shattered_crown_combat.ogg",
  boss: "assets/audio/new audio/snes_shattered_crown_boss.ogg",
};

class MusicPlayer {
  constructor() {
    this.currentKey = null;
    this.audio = null;
    this.muted = false;
    this.volume = 0.22;
  }

  setLevel(level) {
    const map = { off: 0, low: 0.14, med: 0.28, high: 0.48 };
    const vol = map[level] ?? 0.22;
    this.volume = vol;
    this.setMuted(vol === 0);
  }

  play(key) {
    if (this.currentKey === key && this.audio) {
      if (!this.muted && this.audio.paused) {
        this.audio.play().catch(() => {});
      }
      return;
    }
    this.currentKey = key;
    let src = BGM_TRACKS[key];
    if (!src) return;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.loop = true;
      this.audio.preload = "metadata";
    } else {
      this.audio.pause();
    }
    if (src.endsWith(".ogg") && !this.audio.canPlayType("audio/ogg; codecs=vorbis")) {
      src = src.replace(/\.ogg$/i, ".wav");
    }
    this.audio.src = src;
    this.audio.currentTime = 0;
    this.audio.volume = this.muted ? 0 : this.volume;
    if (!this.muted) {
      this.audio.play().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.audio) {
      this.audio.volume = muted ? 0 : this.volume;
      if (muted) this.audio.pause();
      else this.audio.play().catch(() => {});
    }
  }

  unlock() {
    if (this.audio && !this.muted && this.audio.paused) {
      this.audio.play().catch(() => {});
    }
  }

  pauseForBackground() {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }

  resumeFromBackground() {
    if (this.audio && !this.muted && this.audio.paused) {
      this.audio.play().catch(() => {});
    }
  }
}

export const bgm = new MusicPlayer();
