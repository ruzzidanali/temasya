/** All sound is synthesised, so there are no audio files to load or license. */
class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private crowd!: GainNode;
  private noise!: AudioBuffer;
  private rain!: GainNode;
  private rainOn = false;
  muted = false;

  /** Browsers only allow sound after a tap or key press, so call this from one. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.crowd = ctx.createGain();
      this.crowd.gain.value = 0;
      for (const [f, q, g] of [[420, 0.6, 1], [1050, 0.9, 0.5]] as const) {
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = f;
        bp.Q.value = q;
        const gain = ctx.createGain();
        gain.gain.value = g;
        src.connect(bp).connect(gain).connect(this.crowd);
        src.start(0, Math.random() * 2);
      }
      this.crowd.connect(this.master);
      this.rain = ctx.createGain();
      this.rain.gain.value = 0;
      const drops = ctx.createBufferSource(), high = ctx.createBiquadFilter();
      drops.buffer = this.noise;
      drops.loop = true;
      high.type = "highpass";
      high.frequency.value = 2600;
      drops.connect(high).connect(this.rain).connect(this.master);
      drops.start();
      this.setRain(this.rainOn);
      this.setCrowd(0.1);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) this.hush();
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.03);
  }

  setRain(on: boolean) {
    this.rainOn = on;
    if (this.ctx) this.rain.gain.setTargetAtTime(on ? 0.07 : 0, this.ctx.currentTime, 0.4);
  }

  setCrowd(level: number) {
    if (this.ctx) this.crowd.gain.setTargetAtTime(0.03 + level * 0.3, this.ctx.currentTime, 0.35);
  }

  private burst(freq: number, type: BiquadFilterType, len: number, vol: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 2, len + 0.05);
  }

  private tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = "triangle") {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  gun() { this.burst(1800, "lowpass", 0.35, 1.1); this.burst(180, "lowpass", 0.5, 1.2); }
  /** A shoe landing. Each surface has its own weight and grit. */
  step(on: "track" | "sand" | "wood" | "concrete" = "track", vol = 1) {
    const v = vol * (0.85 + Math.random() * 0.3), f = 0.9 + Math.random() * 0.2;
    if (on === "sand") { this.burst(900 * f, "lowpass", 0.16, 0.3 * v); return; }
    if (on === "wood") { this.burst(190 * f, "lowpass", 0.13, 0.55 * v); this.burst(1200 * f, "bandpass", 0.04, 0.12 * v); return; }
    if (on === "concrete") { this.burst(520 * f, "lowpass", 0.06, 0.22 * v); this.burst(2600 * f, "bandpass", 0.03, 0.05 * v); return; }
    this.burst(240 * f, "lowpass", 0.075, 0.38 * v);
    this.burst(2100 * f, "bandpass", 0.035, 0.07 * v);
  }
  push() { this.burst(420, "lowpass", 0.12, 0.45); }
  clatter() { this.burst(900, "bandpass", 0.18, 0.8); [310, 470, 820].forEach((f, i) => this.tone(f, i * 0.05, 0.2, 0.12, "square")); }
  bar() { [1180, 1570].forEach((f, i) => this.tone(f, i * 0.03, 0.5, 0.1, "sine")); this.burst(1400, "bandpass", 0.12, 0.3); }

  /** The whole stadium rising at once. */
  roar(level: number) {
    if (!this.ctx || level < 0.2) return;
    for (const [f, q, vol, len] of [[520, 0.5, 0.5, 2.6], [1300, 0.8, 0.28, 2], [2600, 1.2, 0.08, 1.4]] as const) this.swell(f, q, vol * level, 0.18, len);
  }
  /** A sharp breath in, then a falling groan. */
  gasp() { this.swell(900, 0.9, 0.3, 0.1, 0.5); this.swell(330, 0.8, 0.4, 0.45, 1.3); }
  private swell(freq: number, q: number, vol: number, rise: number, fall: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = "bandpass";
    f.frequency.setValueAtTime(freq, t);
    f.frequency.linearRampToValueAtTime(freq * 0.8, t + rise + fall);
    f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 2);
    s.stop(t + rise + fall + 0.05);
  }

  /** The crowd clapping a jumper in, `rate` claps a second. 0 stops it. */
  claps = 0;
  /** How hard the athlete nearest the camera is breathing, from 0 to 1. */
  effort = 0;
  private clapIn = 0;
  private breathIn = 0;
  private inhale = true;
  /** Called every frame for sounds that repeat. */
  tick(dt: number) {
    if (this.claps > 0 && (this.clapIn -= dt) <= 0) {
      this.clapIn = 1 / this.claps;
      for (let i = 0; i < 5; i++) this.burst(1100 + Math.random() * 1300, "bandpass", 0.05 + Math.random() * 0.05, 0.16);
    }
    if (this.effort > 0.45 && (this.breathIn -= dt) <= 0) {
      this.breathIn = (this.inhale ? 0.42 : 0.5) / (0.6 + this.effort * 0.6);
      this.swell(this.inhale ? 2300 : 1100, 1.4, 0.045 * this.effort, 0.12, 0.26);
      this.inhale = !this.inhale;
    }
  }

  /** The stadium announcer, using the device's own voice. */
  say(text: string) {
    if (this.muted || typeof speechSynthesis === "undefined") return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    u.rate = 0.92;
    u.pitch = 0.85;
    u.volume = 0.9;
    speechSynthesis.speak(u);
  }
  hush() { this.claps = 0; this.effort = 0; if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }

  stumble() { this.tone(130, 0, 0.14, 0.2, "sawtooth"); }
  thud() { this.burst(320, "lowpass", 0.3, 0.9); }
  whoosh() { this.burst(1500, "bandpass", 0.5, 0.4); }
  twang() { this.tone(190, 0, 0.25, 0.3, "sawtooth"); this.burst(2400, "bandpass", 0.16, 0.4); }
  beep() { this.tone(660, 0, 0.18, 0.2, "sine"); }
  foul() { this.tone(220, 0, 0.3, 0.22, "square"); this.tone(165, 0.22, 0.45, 0.22, "square"); }
  good() { [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.08, 0.35, 0.2)); }
  fanfare() {
    ([[392, 0, 0.2], [523, 0.2, 0.2], [659, 0.4, 0.2], [784, 0.6, 0.45], [659, 1.05, 0.2], [784, 1.25, 0.9]] as const).forEach(([f, at, len]) => {
      this.tone(f, at, len + 0.15, 0.2);
      this.tone(f / 2, at, len + 0.15, 0.13, "sawtooth");
    });
  }
}

export const sound = new Sound();
