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
  step() { this.burst(260, "lowpass", 0.07, 0.35); }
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
