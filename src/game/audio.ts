// Procedural WebAudio engine: crisp SFX and an ambient score. No audio assets, no network.
//
// Signal flow:
//   voice -> [pan] -> sfxBus / musicBus -> master -> limiter -> destination
//                         \-> reverbSend -> convolver -> wet -> limiter
//
// Every voice uses a short attack and a smooth exponential release so nothing clicks.

export type SfxName =
  | 'arrow'
  | 'cannon'
  | 'explosion'
  | 'ice'
  | 'iceHit'
  | 'shard'
  | 'lightning'
  | 'place'
  | 'upgrade'
  | 'sell'
  | 'error'
  | 'deny'
  | 'click'
  | 'hover'
  | 'wave'
  | 'waveClear'
  | 'dayClear'
  | 'bossWave'
  | 'bossRoar'
  | 'bossPhase'
  | 'bossDeath'
  | 'summon'
  | 'shieldBreak'
  | 'shieldRestore'
  | 'pulseArm'
  | 'pulseReady'
  | 'pulse'
  | 'coreHit'
  | 'death'
  | 'dawn'
  | 'dusk'
  | 'night'
  | 'boon'
  | 'pick'
  | 'fury'
  | 'win'
  | 'lose';

interface ToneOptions {
  freq: number;
  /** Optional glide target. */
  to?: number;
  type?: OscillatorType;
  dur: number;
  gain: number;
  when: number;
  /** Low-pass cutoff in Hz. */
  filter?: number;
  filterTo?: number;
  q?: number;
  /** -1..1, 0 keeps the voice centred. */
  pan?: number;
  /** Reverb send, 0..1. */
  send?: number;
  /** Initial detune in cents (adds width to layered voices). */
  detune?: number;
  /** Milliseconds of delay after the attack before the release starts. */
  hold?: number;
  dest?: AudioNode;
}

interface NoiseOptions {
  dur: number;
  gain: number;
  when: number;
  type?: BiquadFilterType;
  freq: number;
  freqTo?: number;
  q?: number;
  pan?: number;
  send?: number;
  attack?: number;
  dest?: AudioNode;
}

const CHORDS: number[][] = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [130.81, 196, 261.63],
  [146.83, 196, 246.94],
];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const hz = (v: number): number => Math.max(20, Math.min(20000, v));
const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

/** Concurrent-voice cap per sound so a busy wave never turns into mush. */
const VOICE_CAP: Partial<Record<SfxName, number>> = {
  arrow: 5,
  shard: 4,
  ice: 4,
  iceHit: 4,
  lightning: 4,
  death: 5,
  explosion: 3,
  cannon: 3,
  click: 3,
  hover: 2,
  coreHit: 2,
  pulseReady: 1,
  dawn: 1,
  dusk: 1,
  night: 1,
  boon: 1,
  pick: 2,
  deny: 2,
  dayClear: 1,
  waveClear: 1,
};

const MIN_GAP: Partial<Record<SfxName, number>> = {
  arrow: 0.05,
  ice: 0.06,
  shard: 0.06,
  lightning: 0.09,
  death: 0.05,
  explosion: 0.1,
  cannon: 0.1,
  click: 0.045,
  hover: 0.07,
  error: 0.25,
  deny: 0.25,
  coreHit: 0.12,
  dawn: 2,
  dusk: 2,
  night: 2,
  boon: 0.4,
  pick: 0.15,
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextStepTime = 0;
  private musicPlaying = false;
  private lastPlayed: Partial<Record<SfxName, number>> = {};
  private activeVoices: Partial<Record<SfxName, number>> = {};
  private musicVolume = 0.55;
  private sfxVolume = 0.7;
  private intensity = 0;
  unlocked = false;

  // ---------------------------------------------------------------- lifecycle

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      this.ctx = ctx;

      // Limiter keeps stacked impacts loud but never harsh.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -11;
      limiter.knee.value = 8;
      limiter.ratio.value = 9;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.22;
      limiter.connect(ctx.destination);
      this.limiter = limiter;

      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(limiter);
      this.master = master;

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.musicVolume * 0.4;
      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 1600;
      musicFilter.Q.value = 0.4;
      musicBus.connect(musicFilter);
      musicFilter.connect(master);
      this.musicBus = musicBus;
      this.musicFilter = musicFilter;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.sfxVolume * 0.6;
      sfxBus.connect(master);
      this.sfxBus = sfxBus;

      const convolver = ctx.createConvolver();
      convolver.normalize = true;
      convolver.buffer = this.makeImpulse(ctx, 1.5);
      const wet = ctx.createGain();
      wet.gain.value = 0.9;
      convolver.connect(wet);
      wet.connect(master);
      const send = ctx.createGain();
      send.gain.value = 0.22;
      send.connect(convolver);
      this.reverbSend = send;

      this.noiseBuffer = this.makeNoise(ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.unlocked = true;
    this.applyIntensity();
    if (!this.musicPlaying) this.startMusic();
  }

  dispose(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.musicPlaying = false;
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.master = null;
    this.limiter = null;
    this.musicBus = null;
    this.musicFilter = null;
    this.sfxBus = null;
    this.reverbSend = null;
    this.noiseBuffer = null;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    // Slightly pink noise: softer than white, still crisp under a high-pass.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.6), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.26));
    }
    return buffer;
  }

  private makeImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const envelope = Math.pow(1 - t, 3.2);
        const white = Math.random() * 2 - 1;
        last = last * 0.62 + white * 0.38;
        data[i] = last * envelope * (channel === 0 ? 1 : 0.92);
      }
    }
    return impulse;
  }

  // ---------------------------------------------------------------- mix

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = clamp01(music);
    this.sfxVolume = clamp01(sfx);
    if (this.ctx && this.musicBus && this.sfxBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(this.musicVolume * 0.4, now, 0.08);
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume * 0.6, now, 0.05);
      if (this.reverbSend) this.reverbSend.gain.setTargetAtTime(0.1 + this.sfxVolume * 0.2, now, 0.1);
    }
  }

  setIntensity(value: number): void {
    this.intensity = clamp01(value);
    this.applyIntensity();
  }

  private applyIntensity(): void {
    if (!this.ctx || !this.musicFilter) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.setTargetAtTime(1400 + this.intensity * 4200, now, 0.6);
  }

  // ---------------------------------------------------------------- voices

  private tone(o: ToneOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const dest = o.dest ?? this.sfxBus;
    if (!dest) return;
    const when = o.when;
    const dur = Math.max(0.04, o.dur);
    const attack = Math.min(0.03, dur * 0.35);
    const hold = Math.max(0, Math.min(o.hold ?? dur * 0.35, dur - attack - 0.02));
    const releaseStart = when + attack + hold;
    const end = when + dur;
    const peak = Math.max(0.0002, Math.min(1, o.gain));

    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(hz(o.freq), when);
    if (o.to && o.to !== o.freq) osc.frequency.exponentialRampToValueAtTime(hz(o.to), end);
    if (o.detune) osc.detune.setValueAtTime(o.detune, when);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + attack);
    gain.gain.setValueAtTime(peak, Math.max(when + attack, releaseStart));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    let node: AudioNode = gain;
    if (o.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(hz(o.filter), when);
      if (o.filterTo) filter.frequency.exponentialRampToValueAtTime(hz(o.filterTo), end);
      filter.Q.value = o.q ?? 0.6;
      gain.connect(filter);
      node = filter;
    }
    if (o.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, o.pan));
      node.connect(panner);
      node = panner;
    }
    node.connect(dest);
    if (o.send && this.reverbSend) {
      const tap = ctx.createGain();
      tap.gain.value = clamp01(o.send) * 0.9;
      node.connect(tap);
      tap.connect(this.reverbSend);
    }
    osc.connect(gain);
    osc.start(when);
    osc.stop(end + 0.06);
  }

  private burst(o: NoiseOptions): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const dest = o.dest ?? this.sfxBus;
    if (!dest) return;
    const when = o.when;
    const dur = Math.max(0.03, o.dur);
    const attack = Math.min(o.attack ?? 0.006, dur * 0.4);
    const peak = Math.max(0.0002, Math.min(1, o.gain));

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = rand(0.92, 1.08);

    const filter = ctx.createBiquadFilter();
    filter.type = o.type ?? 'bandpass';
    filter.frequency.setValueAtTime(hz(o.freq), when);
    if (o.freqTo) filter.frequency.exponentialRampToValueAtTime(hz(o.freqTo), when + dur);
    filter.Q.value = o.q ?? 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    src.connect(filter);
    filter.connect(gain);
    let node: AudioNode = gain;
    if (o.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, o.pan));
      node.connect(panner);
      node = panner;
    }
    node.connect(dest);
    if (o.send && this.reverbSend) {
      const tap = ctx.createGain();
      tap.gain.value = clamp01(o.send) * 0.9;
      node.connect(tap);
      tap.connect(this.reverbSend);
    }
    src.start(when);
    src.stop(when + dur + 0.03);
  }

  /** Warm bell: fundamental plus two quiet partials. Used by chimes and rewards. */
  private bell(freq: number, when: number, gain: number, dur = 0.9, send = 0.5, dest?: AudioNode): void {
    this.tone({ freq, dur, gain, when, type: 'sine', hold: dur * 0.12, send, dest, filter: freq * 6 });
    this.tone({ freq: freq * 2.01, dur: dur * 0.7, gain: gain * 0.28, when: when + 0.008, type: 'sine', send, dest });
    this.tone({ freq: freq * 3.02, dur: dur * 0.45, gain: gain * 0.12, when: when + 0.014, type: 'triangle', send, dest });
  }

  // ---------------------------------------------------------------- music

  startMusic(): void {
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.nextStepTime = this.ctx.currentTime + 0.2;
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  private schedule(): void {
    if (!this.ctx) return;
    while (this.nextStepTime < this.ctx.currentTime + 0.5) {
      this.scheduleStep(this.step, this.nextStepTime);
      this.nextStepTime += 0.32;
      this.step += 1;
    }
  }

  private scheduleStep(step: number, when: number): void {
    if (!this.ctx || !this.musicBus) return;
    const bus = this.musicBus;
    const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
    const beat = step % 8;
    if (beat === 0) {
      chord.forEach((freq, i) => {
        this.tone({
          freq: freq / 2,
          dur: 3.1,
          gain: 0.055,
          when: when + i * 0.012,
          type: 'sine',
          dest: bus,
          filter: 900,
          hold: 1.6,
          send: 0.3,
          pan: (i - 1) * 0.18,
        });
        this.tone({
          freq,
          dur: 3,
          gain: 0.02,
          when: when + 0.03 + i * 0.014,
          type: 'triangle',
          dest: bus,
          filter: 2400,
          hold: 1.4,
          send: 0.35,
          pan: (i - 1) * -0.14,
        });
      });
    }
    if (beat === 0 || beat === 4) {
      this.tone({ freq: chord[0] / 4, dur: 1.5, gain: 0.06, when, type: 'sine', dest: bus, filter: 260, hold: 0.5 });
    }
    const pattern = [0, 2, 1, 2, 0, 1, 2, 1];
    if (beat !== 3 && (step % 2 === 0 || this.intensity > 0.5)) {
      const note = chord[pattern[beat]] * (this.intensity > 0.6 && beat === 6 ? 4 : 2);
      this.tone({
        freq: note,
        dur: 0.34,
        gain: 0.018 + this.intensity * 0.012,
        when,
        type: 'triangle',
        dest: bus,
        filter: 3200,
        send: 0.4,
        pan: rand(-0.25, 0.25),
      });
    }
    if (this.intensity > 0.55 && beat % 2 === 0) {
      this.tone({ freq: chord[0] / 2, dur: 0.2, gain: 0.008, when, type: 'sawtooth', dest: bus, filter: 420 });
    }
    if (this.intensity > 0.75 && beat === 2) {
      this.burst({ dur: 0.3, gain: 0.012, when, type: 'bandpass', freq: 3200, q: 1.2, dest: bus, send: 0.4 });
    }
  }

  // ---------------------------------------------------------------- sfx

  private canPlay(name: SfxName, now: number): boolean {
    const gap = MIN_GAP[name] ?? 0.03;
    const last = this.lastPlayed[name];
    if (last !== undefined && now - last < gap) return false;
    const cap = VOICE_CAP[name] ?? 4;
    if ((this.activeVoices[name] ?? 0) >= cap) return false;
    return true;
  }

  private track(name: SfxName, dur: number): void {
    this.activeVoices[name] = (this.activeVoices[name] ?? 0) + 1;
    window.setTimeout(() => {
      this.activeVoices[name] = Math.max(0, (this.activeVoices[name] ?? 1) - 1);
    }, Math.max(60, dur * 1000 + 80));
  }

  play(name: string): void {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.001) return;
    const now = this.ctx.currentTime;
    const sfx = name as SfxName;
    if (!this.canPlay(sfx, now)) return;
    this.lastPlayed[sfx] = now;

    const out = this.sfxBus;
    const pan = rand(-0.22, 0.22);

    switch (sfx) {
      // ------------------------------------------------ towers
      case 'arrow': {
        this.track('arrow', 0.12);
        this.burst({ dur: 0.09, gain: 0.12, when: now, type: 'highpass', freq: 2400, freqTo: 5200, q: 0.7, pan });
        this.tone({ freq: 1400, to: 320, dur: 0.09, gain: 0.035, when: now, type: 'triangle', filter: 5200, pan });
        this.burst({ dur: 0.05, gain: 0.06, when: now + 0.02, type: 'bandpass', freq: 900, q: 1.1, pan });
        break;
      }
      case 'cannon': {
        this.track('cannon', 0.4);
        this.tone({ freq: 130, to: 46, dur: 0.34, gain: 0.2, when: now, type: 'sine', filter: 520, hold: 0.02, send: 0.25 });
        this.burst({ dur: 0.26, gain: 0.13, when: now, type: 'lowpass', freq: 900, freqTo: 260, q: 0.9, pan, send: 0.2 });
        this.burst({ dur: 0.07, gain: 0.05, when: now, type: 'highpass', freq: 1800, q: 0.7 });
        break;
      }
      case 'explosion': {
        this.track('explosion', 0.7);
        this.tone({ freq: 84, to: 30, dur: 0.55, gain: 0.24, when: now, type: 'sine', filter: 300, hold: 0.04, send: 0.4 });
        this.burst({ dur: 0.5, gain: 0.17, when: now, type: 'lowpass', freq: 1200, freqTo: 180, q: 0.8, pan: 0, send: 0.35 });
        this.burst({ dur: 0.16, gain: 0.06, when: now + 0.01, type: 'highpass', freq: 2600, q: 0.6, send: 0.2 });
        break;
      }
      case 'ice': {
        this.track('ice', 0.3);
        this.tone({ freq: 1900, to: 2600, dur: 0.2, gain: 0.045, when: now, type: 'sine', filter: 7000, pan, send: 0.35 });
        this.tone({ freq: 2830, to: 3800, dur: 0.16, gain: 0.02, when: now + 0.01, type: 'sine', send: 0.4 });
        this.burst({ dur: 0.16, gain: 0.035, when: now, type: 'highpass', freq: 4200, q: 0.6, pan });
        break;
      }
      case 'iceHit': {
        this.track('iceHit', 0.35);
        this.tone({ freq: 1400, to: 700, dur: 0.24, gain: 0.05, when: now, type: 'triangle', filter: 5200, send: 0.4 });
        this.burst({ dur: 0.22, gain: 0.05, when: now, type: 'bandpass', freq: 2800, freqTo: 1600, q: 1.4, pan });
        break;
      }
      case 'shard': {
        this.track('shard', 0.22);
        this.tone({ freq: 2200, to: 1400, dur: 0.13, gain: 0.035, when: now, type: 'triangle', filter: 8000, pan, send: 0.3 });
        this.burst({ dur: 0.08, gain: 0.03, when: now, type: 'highpass', freq: 5000 });
        break;
      }
      case 'lightning': {
        this.track('lightning', 0.3);
        this.tone({ freq: 160, to: 90, dur: 0.18, gain: 0.075, when: now, type: 'sawtooth', filter: 2400, pan });
        this.burst({ dur: 0.2, gain: 0.09, when: now, type: 'highpass', freq: 1500, freqTo: 6000, q: 0.7, send: 0.25 });
        this.tone({ freq: 1200, to: 420, dur: 0.1, gain: 0.02, when: now + 0.012, type: 'square', filter: 3200 });
        break;
      }
      // ------------------------------------------------ build
      case 'place': {
        this.track('place', 0.5);
        this.tone({ freq: 190, to: 110, dur: 0.2, gain: 0.11, when: now, type: 'triangle', filter: 900, send: 0.2 });
        this.burst({ dur: 0.1, gain: 0.06, when: now, type: 'lowpass', freq: 800, q: 1, pan });
        this.bell(740, now + 0.05, 0.03, 0.5, 0.5);
        break;
      }
      case 'upgrade': {
        this.track('upgrade', 0.8);
        [523.25, 659.25, 880].forEach((f, i) => this.bell(f, now + i * 0.075, 0.045, 0.55, 0.45));
        this.tone({ freq: 130.81, dur: 0.5, gain: 0.04, when: now, type: 'sine', filter: 400, send: 0.1 });
        break;
      }
      case 'sell': {
        this.track('sell', 0.45);
        [880, 659.25, 440].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.16, gain: 0.04, when: now + i * 0.055, type: 'triangle', filter: 3200, send: 0.3 }),
        );
        break;
      }
      case 'error':
      case 'deny': {
        this.track(sfx, 0.3);
        const soft = sfx === 'deny';
        this.tone({ freq: soft ? 233 : 180, dur: 0.16, gain: soft ? 0.06 : 0.055, when: now, type: 'triangle', filter: 900, send: 0.15 });
        this.tone({ freq: soft ? 196 : 132, dur: 0.2, gain: soft ? 0.05 : 0.05, when: now + 0.09, type: 'sine', filter: 700 });
        break;
      }
      case 'click': {
        this.track('click', 0.08);
        this.tone({ freq: 780, to: 620, dur: 0.05, gain: 0.028, when: now, type: 'triangle', filter: 3200 });
        break;
      }
      case 'hover': {
        this.track('hover', 0.08);
        this.tone({ freq: 1180, dur: 0.04, gain: 0.012, when: now, type: 'sine', filter: 4000 });
        break;
      }
      // ------------------------------------------------ day cycle
      case 'wave':
      case 'dawn': {
        this.track(sfx, 1.1);
        const warm = sfx === 'dawn';
        const notes = warm ? [293.66, 392, 523.25] : [196, 294, 392];
        notes.forEach((f, i) => this.bell(f, now + i * (warm ? 0.11 : 0.15), warm ? 0.05 : 0.045, warm ? 0.9 : 0.75, 0.55));
        this.tone({ freq: 73.42, dur: 0.9, gain: 0.07, when: now, type: 'sine', filter: 320, send: 0.2 });
        if (warm) this.burst({ dur: 0.7, gain: 0.03, when: now, type: 'highpass', freq: 3000, freqTo: 6000, send: 0.5 });
        break;
      }
      case 'dusk': {
        this.track('dusk', 1.1);
        [523.25, 392, 293.66].forEach((f, i) => this.bell(f, now + i * 0.14, 0.04, 0.85, 0.55));
        this.tone({ freq: 65.41, dur: 1, gain: 0.06, when: now, type: 'sine', filter: 280, send: 0.25 });
        break;
      }
      case 'night': {
        this.track('night', 1.3);
        this.tone({ freq: 1760, dur: 1.1, gain: 0.016, when: now, type: 'sine', send: 0.7, pan: -0.3 });
        this.tone({ freq: 2637, dur: 0.9, gain: 0.01, when: now + 0.08, type: 'sine', send: 0.7, pan: 0.35 });
        this.bell(880, now + 0.04, 0.022, 1.1, 0.65);
        this.burst({ dur: 0.9, gain: 0.02, when: now, type: 'bandpass', freq: 5200, q: 1.4, send: 0.6 });
        break;
      }
      case 'waveClear':
      case 'dayClear': {
        this.track(sfx, 1);
        [392, 523.25, 659.25, 783.99].forEach((f, i) => this.bell(f, now + i * 0.1, 0.042, 0.9, 0.55));
        this.tone({ freq: 196, dur: 1, gain: 0.05, when: now, type: 'sine', filter: 500, send: 0.25 });
        break;
      }
      case 'boon': {
        this.track('boon', 0.8);
        [1046.5, 1318.5, 1568, 2093].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.3, gain: 0.02, when: now + i * 0.055, type: 'sine', send: 0.65, pan: (i - 1.5) * 0.25 }),
        );
        this.bell(523.25, now, 0.04, 0.7, 0.55);
        break;
      }
      case 'pick': {
        this.track('pick', 0.5);
        this.bell(659.25, now, 0.05, 0.5, 0.5);
        this.bell(987.77, now + 0.07, 0.04, 0.55, 0.55);
        this.burst({ dur: 0.06, gain: 0.03, when: now, type: 'highpass', freq: 4000 });
        break;
      }
      case 'fury': {
        // Rift Fury milestone: a bright three-note lift with a glassy sparkle on top.
        this.track('fury', 0.55);
        [783.99, 1046.5, 1567.98].forEach((f, i) =>
          this.tone({
            freq: f,
            dur: 0.24,
            gain: 0.03,
            when: now + i * 0.045,
            type: 'triangle',
            filter: 5200,
            send: 0.45,
            pan: (i - 1) * 0.25,
          }),
        );
        this.bell(2093, now + 0.11, 0.02, 0.35, 0.6);
        this.burst({ dur: 0.14, gain: 0.026, when: now, type: 'highpass', freq: 5200, send: 0.3 });
        break;
      }
      // ------------------------------------------------ boss
      case 'bossWave': {
        this.track('bossWave', 2.1);
        this.tone({ freq: 65.41, to: 49, dur: 1.9, gain: 0.15, when: now, type: 'sawtooth', filter: 300, hold: 0.4, send: 0.35 });
        this.tone({ freq: 98, to: 73.42, dur: 1.5, gain: 0.07, when: now, type: 'sine', filter: 420, send: 0.3 });
        this.burst({ dur: 1.4, gain: 0.055, when: now, type: 'lowpass', freq: 420, freqTo: 180, q: 0.8, send: 0.4 });
        break;
      }
      case 'bossRoar': {
        this.track('bossRoar', 1.5);
        this.tone({ freq: 58, to: 41, dur: 1.3, gain: 0.16, when: now, type: 'sawtooth', filter: 260, filterTo: 140, hold: 0.5, send: 0.4 });
        this.tone({ freq: 87, to: 58, dur: 1.1, gain: 0.05, when: now, type: 'square', filter: 380, send: 0.3 });
        this.burst({ dur: 1, gain: 0.07, when: now, type: 'lowpass', freq: 500, freqTo: 200, q: 0.9, send: 0.35 });
        break;
      }
      case 'bossPhase': {
        this.track('bossPhase', 0.9);
        this.tone({ freq: 120, to: 480, dur: 0.6, gain: 0.09, when: now, type: 'sawtooth', filter: 1600, hold: 0.1, send: 0.35 });
        this.burst({ dur: 0.5, gain: 0.08, when: now, type: 'bandpass', freq: 900, freqTo: 2200, q: 1.1, send: 0.3 });
        break;
      }
      case 'bossDeath': {
        this.track('bossDeath', 2.6);
        this.tone({ freq: 92, to: 28, dur: 2.2, gain: 0.18, when: now, type: 'sine', filter: 340, hold: 0.2, send: 0.45 });
        this.burst({ dur: 2, gain: 0.1, when: now, type: 'lowpass', freq: 700, freqTo: 140, q: 0.8, send: 0.4 });
        [392, 329.63, 261.63].forEach((f, i) => this.bell(f, now + 0.6 + i * 0.22, 0.04, 1.1, 0.6));
        break;
      }
      case 'summon': {
        this.track('summon', 0.6);
        this.tone({ freq: 170, to: 520, dur: 0.5, gain: 0.05, when: now, type: 'triangle', filter: 1200, send: 0.45 });
        this.tone({ freq: 255, to: 780, dur: 0.42, gain: 0.035, when: now + 0.07, type: 'sine', filter: 1800, send: 0.5 });
        break;
      }
      case 'shieldBreak': {
        this.track('shieldBreak', 0.5);
        this.burst({ dur: 0.35, gain: 0.12, when: now, type: 'highpass', freq: 2000, freqTo: 5000, q: 0.7, send: 0.3 });
        [1760, 1318.5, 987.77].forEach((f, i) => this.tone({ freq: f, dur: 0.2, gain: 0.035, when: now + i * 0.04, type: 'sine', filter: 7000, send: 0.4 }));
        break;
      }
      case 'shieldRestore': {
        this.track('shieldRestore', 0.7);
        this.tone({ freq: 392, to: 880, dur: 0.5, gain: 0.04, when: now, type: 'sine', filter: 2400, send: 0.5 });
        this.bell(659.25, now + 0.1, 0.03, 0.6, 0.55);
        break;
      }
      // ------------------------------------------------ core & pulse
      case 'pulseArm': {
        this.track('pulseArm', 0.6);
        this.tone({ freq: 300, to: 900, dur: 0.45, gain: 0.045, when: now, type: 'sine', filter: 2200, send: 0.4 });
        break;
      }
      case 'pulseReady': {
        this.track('pulseReady', 0.8);
        this.bell(659.25, now, 0.05, 0.7, 0.55);
        this.bell(987.77, now + 0.12, 0.04, 0.75, 0.6);
        break;
      }
      case 'pulse': {
        this.track('pulse', 1.1);
        this.tone({ freq: 60, to: 28, dur: 0.9, gain: 0.16, when: now, type: 'sine', filter: 320, hold: 0.08, send: 0.4 });
        this.burst({ dur: 0.8, gain: 0.11, when: now, type: 'lowpass', freq: 900, freqTo: 200, q: 0.7, send: 0.4 });
        [880, 1320].forEach((f, i) => this.tone({ freq: f, dur: 0.7, gain: 0.022, when: now + 0.06 + i * 0.05, type: 'sine', filter: 5000, send: 0.6 }));
        break;
      }
      case 'coreHit': {
        this.track('coreHit', 0.6);
        this.tone({ freq: 74, to: 40, dur: 0.45, gain: 0.16, when: now, type: 'sine', filter: 300, hold: 0.04, send: 0.25 });
        this.burst({ dur: 0.3, gain: 0.09, when: now, type: 'lowpass', freq: 620, freqTo: 260, q: 0.9 });
        this.tone({ freq: 330, to: 220, dur: 0.22, gain: 0.025, when: now + 0.04, type: 'square', filter: 1000 });
        break;
      }
      case 'death': {
        this.track('death', 0.25);
        this.tone({ freq: rand(300, 360), to: 90, dur: 0.18, gain: 0.035, when: now, type: 'triangle', filter: 1400, pan, send: 0.2 });
        this.burst({ dur: 0.1, gain: 0.03, when: now, type: 'bandpass', freq: 1200, q: 1, pan });
        break;
      }
      // ------------------------------------------------ results
      case 'win': {
        this.track('win', 2.2);
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, now + i * 0.15, 0.055, 1.1, 0.6));
        this.tone({ freq: 196, dur: 1.8, gain: 0.09, when: now, type: 'sine', filter: 700, send: 0.35 });
        this.tone({ freq: 261.63, dur: 1.6, gain: 0.05, when: now + 0.05, type: 'triangle', filter: 1600, send: 0.4 });
        break;
      }
      case 'lose': {
        this.track('lose', 2);
        [329.63, 293.66, 246.94, 196].forEach((f, i) => this.bell(f, now + i * 0.2, 0.045, 1, 0.55));
        this.tone({ freq: 98, dur: 1.5, gain: 0.07, when: now, type: 'sine', filter: 320, send: 0.3 });
        break;
      }
      default:
        break;
    }
  }
}
