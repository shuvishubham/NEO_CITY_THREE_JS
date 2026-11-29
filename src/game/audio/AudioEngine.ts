/**
 * Procedural game audio (Web Audio API): every sound is synthesised, so there
 * are no audio files to download. Browser-only; created lazily and resumed on
 * the first user gesture (autoplay policy).
 */

export type Surface = "sidewalk" | "road" | "grass";
export type Sfx =
  | "uiHover"
  | "uiClick"
  | "uiBack"
  | "door"
  | "talk"
  | "pickup"
  | "checkpoint"
  | "complete"
  | "fail"
  | "cash"
  | "briefing";

export interface Volumes {
  master: number;
  sfx: number;
  ambient: number;
  muted: boolean;
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ambient!: GainNode;
  private engineBus!: GainNode;
  private noise!: AudioBuffer;
  private volumes: Volumes = { master: 0.8, sfx: 0.9, ambient: 0.6, muted: false };

  // Continuous voices.
  private hum: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private engine: { osc1: OscillatorNode; osc2: OscillatorNode; filter: BiquadFilterNode; gain: GainNode; noiseGain: GainNode } | null = null;
  private skid: { gain: GainNode } | null = null;
  private nextBird = 0;
  private nextCricket = 0;

  get ready() {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Call from a user gesture (click / key). Safe to call repeatedly. */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.sfx = this.bus();
      this.ambient = this.bus();
      this.engineBus = this.bus();
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.startAmbience();
      this.applyVolumes();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setVolumes(v: Volumes) {
    this.volumes = v;
    this.applyVolumes();
  }

  /** Pause everything (game paused / tab hidden). */
  setSuspended(suspended: boolean) {
    if (!this.ctx) return;
    if (suspended && this.ctx.state === "running") void this.ctx.suspend();
    if (!suspended && this.ctx.state === "suspended") void this.ctx.resume();
  }

  private bus() {
    const g = this.ctx!.createGain();
    g.connect(this.master);
    return g;
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const v = this.volumes;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : v.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(v.sfx, t, 0.05);
    this.engineBus.gain.setTargetAtTime(v.sfx * 0.8, t, 0.05);
    this.ambient.gain.setTargetAtTime(v.ambient, t, 0.05);
  }

  // ── Building blocks ──────────────────────────────────────────────────────

  private noiseBurst(dest: AudioNode, at: number, duration: number, type: BiquadFilterType, freq: number, q: number, gain: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(f).connect(g).connect(dest);
    src.start(at, Math.random() * 1.5, duration + 0.05);
  }

  private tone(dest: AudioNode, at: number, freq: number, duration: number, gain: number, type: OscillatorType = "sine", toFreq?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, at + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + duration + 0.05);
  }

  // ── Ambience ─────────────────────────────────────────────────────────────

  private startAmbience() {
    const ctx = this.ctx!;
    // Distant traffic / city hum: looped brown-ish noise through a low-pass.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 320;
    const gain = ctx.createGain();
    gain.gain.value = 0.09;
    src.connect(filter).connect(gain).connect(this.ambient);
    src.start();
    this.hum = { gain, filter };
  }

  /** Per-frame ambience: hum level, birds by day, crickets at night. */
  updateAmbience(night: number, busy: number) {
    if (!this.ready || !this.hum) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.hum.gain.gain.setTargetAtTime(0.05 + busy * 0.06 + (1 - night) * 0.03, t, 0.5);
    this.hum.filter.frequency.setTargetAtTime(260 + busy * 200, t, 0.5);
    if (night < 0.5 && t > this.nextBird) {
      this.nextBird = t + 1.5 + Math.random() * 5;
      const base = 2600 + Math.random() * 1800;
      for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) {
        this.tone(this.ambient, t + i * 0.11, base, 0.08, 0.025 * (1 - night), "sine", base * (1.2 + Math.random() * 0.4));
      }
    }
    if (night > 0.5 && t > this.nextCricket) {
      this.nextCricket = t + 0.6 + Math.random() * 1.6;
      for (let i = 0; i < 3; i++) this.tone(this.ambient, t + i * 0.045, 4400 + Math.random() * 300, 0.03, 0.012 * night, "triangle");
    }
  }

  // ── Player ───────────────────────────────────────────────────────────────

  footstep(surface: Surface, running: boolean) {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    const loud = running ? 1.4 : 1;
    if (surface === "grass") this.noiseBurst(this.sfx, t, 0.09, "bandpass", 900, 0.8, 0.12 * loud);
    else this.noiseBurst(this.sfx, t, 0.05, "bandpass", surface === "road" ? 1500 : 2300, 1.4, 0.16 * loud);
    this.tone(this.sfx, t, 95, 0.07, 0.07 * loud, "sine", 60);
  }

  land(strength: number) {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    this.noiseBurst(this.sfx, t, 0.14, "lowpass", 700, 0.7, Math.min(0.4, 0.1 + strength * 0.03));
    this.tone(this.sfx, t, 80, 0.16, Math.min(0.3, strength * 0.03), "sine", 45);
  }

  // ── Vehicles ─────────────────────────────────────────────────────────────

  /** Engine on/off + per-frame state for the car the player drives. */
  setEngine(on: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (on && !this.engine) {
      const osc1 = ctx.createOscillator();
      osc1.type = "sawtooth";
      const osc2 = ctx.createOscillator();
      osc2.type = "square";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 500;
      filter.Q.value = 2;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain).connect(this.engineBus);
      const nsrc = ctx.createBufferSource();
      nsrc.buffer = this.noise;
      nsrc.loop = true;
      const nf = ctx.createBiquadFilter();
      nf.type = "bandpass";
      nf.frequency.value = 1100;
      nf.Q.value = 0.9;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      nsrc.connect(nf).connect(noiseGain).connect(this.engineBus);
      osc1.start();
      osc2.start();
      nsrc.start();
      this.engine = { osc1, osc2, filter, gain, noiseGain };
      this.skid = { gain: noiseGain };
      this.door();
    } else if (!on && this.engine) {
      const e = this.engine;
      const t = ctx.currentTime;
      e.gain.gain.setTargetAtTime(0, t, 0.08);
      e.noiseGain.gain.setTargetAtTime(0, t, 0.05);
      e.osc1.stop(t + 0.4);
      e.osc2.stop(t + 0.4);
      this.engine = null;
      this.skid = null;
      this.door();
    }
  }

  /** speed in m/s, throttle 0..1, slide 0..1 */
  updateEngine(speed: number, throttle: number, slide: number) {
    if (!this.ready || !this.engine) return;
    const t = this.ctx!.currentTime;
    // Fake gearbox: rpm climbs within each gear band, then drops on a shift.
    const gears = [0, 6, 12, 18, 24, 32];
    let g = 0;
    while (g < gears.length - 2 && speed > gears[g + 1]) g++;
    const within = (speed - gears[g]) / (gears[g + 1] - gears[g]);
    const rpm = 0.25 + Math.min(1, within) * 0.75;
    const f = 38 + rpm * 85 + throttle * 8;
    this.engine.osc1.frequency.setTargetAtTime(f, t, 0.05);
    this.engine.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(380 + throttle * 900 + rpm * 400, t, 0.08);
    this.engine.gain.gain.setTargetAtTime(0.07 + throttle * 0.06 + rpm * 0.03, t, 0.08);
    this.skid!.gain.gain.setTargetAtTime(slide * 0.22, t, 0.05);
  }

  impact(strength: number) {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    const s = Math.min(1, strength / 14);
    this.noiseBurst(this.sfx, t, 0.25 + s * 0.2, "lowpass", 900 + s * 1200, 0.6, 0.15 + s * 0.4);
    this.tone(this.sfx, t, 70, 0.3, 0.1 + s * 0.3, "sine", 40);
  }

  door() {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    this.tone(this.sfx, t, 140, 0.12, 0.18, "sine", 70);
    this.noiseBurst(this.sfx, t + 0.01, 0.05, "highpass", 2500, 0.7, 0.08);
  }

  // ── One-shots ────────────────────────────────────────────────────────────

  play(name: Sfx) {
    if (!this.ready) return;
    const t = this.ctx!.currentTime;
    const d = this.sfx;
    switch (name) {
      case "uiHover":
        return this.tone(d, t, 1800, 0.035, 0.025, "sine");
      case "uiClick":
        this.tone(d, t, 880, 0.06, 0.08, "triangle");
        return this.tone(d, t + 0.05, 1320, 0.08, 0.06, "triangle");
      case "uiBack":
        this.tone(d, t, 990, 0.06, 0.07, "triangle");
        return this.tone(d, t + 0.05, 660, 0.08, 0.06, "triangle");
      case "door":
        return this.door();
      case "talk":
        for (let i = 0; i < 4; i++) this.tone(d, t + i * 0.06, 300 + Math.random() * 250, 0.05, 0.05, "square");
        return;
      case "briefing":
        this.tone(d, t, 523, 0.12, 0.08, "triangle");
        return this.tone(d, t + 0.1, 784, 0.18, 0.08, "triangle");
      case "pickup":
        [659, 880, 1175].forEach((f, i) => this.tone(d, t + i * 0.07, f, 0.14, 0.1, "triangle"));
        return;
      case "checkpoint":
        this.tone(d, t, 1568, 0.35, 0.1, "sine");
        return this.tone(d, t, 2093, 0.25, 0.05, "sine");
      case "complete":
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(d, t + i * 0.09, f, 0.35, 0.1, "triangle"));
        return;
      case "fail":
        [392, 330, 262].forEach((f, i) => this.tone(d, t + i * 0.16, f, 0.3, 0.1, "sawtooth"));
        return;
      case "cash":
        this.noiseBurst(d, t, 0.06, "highpass", 5000, 0.7, 0.1);
        this.tone(d, t + 0.05, 2637, 0.25, 0.08, "sine");
        return this.tone(d, t + 0.12, 3136, 0.35, 0.07, "sine");
    }
  }
}

/** Shared engine (one per page). */
export const audio = new AudioEngine();

/** UI helper: unlock on interaction and play a UI sound. */
export function uiSound(name: "uiHover" | "uiClick" | "uiBack") {
  audio.unlock();
  audio.play(name);
}
