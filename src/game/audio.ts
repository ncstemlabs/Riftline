// Procedural WebAudio music and SFX. No external audio assets.

type SfxName =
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
  | 'click'
  | 'wave'
  | 'waveClear'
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
  | 'win'
  | 'lose';

const CHORDS: number[][] = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [130.81, 196, 261.63],
  [146.83, 196, 246.94],
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextStepTime = 0;
  private musicPlaying = false;
  private lastPlayed: Record<string, number> = {};
  private musicVolume = 0.55;
  private sfxVolume = 0.7;
  private intensity = 0;
  unlocked = false;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicVolume * 0.42;
      this.musicBus.connect(this.master);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume * 0.6;
      this.sfxBus.connect(this.master);
      this.noiseBuffer = this.makeNoise(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.unlocked = true;
    if (!this.musicPlaying) this.startMusic();
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.96 * last + 0.04 * white;
      data[i] = last * 2.4;
    }
    return buffer;
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.ctx && this.musicBus && this.sfxBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(this.musicVolume * 0.42, now, 0.08);
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume * 0.6, now, 0.05);
    }
  }

  setIntensity(value: number): void {
    this.intensity = Math.max(0, Math.min(1, value));
  }

  startMusic(): void {
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.nextStepTime = this.ctx.currentTime + 0.15;
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  private schedule(): void {
    if (!this.ctx) return;
    while (this.nextStepTime < this.ctx.currentTime + 0.45) {
      this.scheduleStep(this.step, this.nextStepTime);
      this.nextStepTime += 0.31;
      this.step += 1;
    }
  }

  private scheduleStep(step: number, when: number): void {
    if (!this.ctx || !this.musicBus) return;
    const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
    const beat = step % 8;
    if (beat === 0) {
      // Pad chord
      chord.forEach((freq, i) => {
        this.tone(freq / 2, 3.1, 'sine', 0.07, when + i * 0.01, this.musicBus!, 620);
        this.tone(freq, 3.0, 'triangle', 0.025, when + 0.02 + i * 0.012, this.musicBus!, 1100);
      });
    }
    if (beat === 0 || beat === 4) {
      this.tone(chord[0] / 4, 1.6, 'sine', 0.07, when, this.musicBus, 180);
    }
    const pattern = [0, 2, 1, 2, 0, 1, 2, 1];
    if (beat !== 3 && (step % 2 === 0 || this.intensity > 0.5)) {
      const note = chord[pattern[beat]] * (this.intensity > 0.6 && beat === 6 ? 4 : 2);
      this.tone(note, 0.32, 'triangle', 0.026 + this.intensity * 0.015, when, this.musicBus, 2400);
    }
    if (this.intensity > 0.5 && beat % 2 === 0) {
      this.tone(chord[0] / 2, 0.18, 'sawtooth', 0.012, when, this.musicBus, 300);
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainValue: number,
    when: number,
    dest: AudioNode,
    filterFreq?: number,
    freqEnd?: number,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), when);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), when + duration);
    const peak = Math.max(0.0002, gainValue);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + Math.min(0.03, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    let node: AudioNode = gain;
    if (filterFreq) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      gain.connect(filter);
      node = filter;
    }
    osc.connect(gain);
    node.connect(dest);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  private noise(duration: number, gainValue: number, when: number, filterType: BiquadFilterType, freq: number, q = 0.8): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxBus) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(when);
    src.stop(when + duration + 0.02);
  }

  play(name: string): void {
    if (!this.ctx || !this.sfxBus || this.sfxVolume <= 0.001) return;
    const now = this.ctx.currentTime;
    const throttle: Record<string, number> = {
      arrow: 0.045,
      ice: 0.06,
      shard: 0.06,
      lightning: 0.08,
      death: 0.05,
      hit: 0.04,
      explosion: 0.09,
      cannon: 0.09,
      error: 0.25,
      click: 0.04,
    };
    const min = throttle[name] ?? 0.03;
    if (this.lastPlayed[name] && now - this.lastPlayed[name] < min) return;
    this.lastPlayed[name] = now;
    const out = this.sfxBus;
    switch (name as SfxName) {
      case 'arrow':
        this.tone(880, 0.08, 'triangle', 0.06, now, out, 2600, 320);
        this.noise(0.05, 0.025, now, 'highpass', 2200);
        break;
      case 'cannon':
        this.tone(110, 0.3, 'sine', 0.22, now, out, 420, 42);
        this.noise(0.22, 0.12, now, 'lowpass', 900);
        break;
      case 'explosion':
        this.tone(72, 0.42, 'sine', 0.26, now, out, 260, 32);
        this.noise(0.5, 0.2, now, 'lowpass', 700);
        this.noise(0.2, 0.08, now + 0.02, 'highpass', 1200);
        break;
      case 'ice':
        this.tone(1500, 0.22, 'sine', 0.05, now, out, 5200, 2400);
        this.noise(0.16, 0.035, now, 'highpass', 3000);
        break;
      case 'iceHit':
        this.tone(1200, 0.25, 'triangle', 0.05, now, out, 4200, 600);
        this.noise(0.2, 0.05, now, 'bandpass', 2600, 1.5);
        break;
      case 'shard':
        this.tone(1900, 0.12, 'triangle', 0.045, now, out, 6000, 1200);
        break;
      case 'lightning':
        this.tone(140, 0.22, 'sawtooth', 0.1, now, out, 3400, 70);
        this.noise(0.2, 0.09, now, 'highpass', 1600);
        this.tone(900, 0.09, 'square', 0.02, now + 0.01, out, 3000, 400);
        break;
      case 'place':
        this.tone(180, 0.18, 'triangle', 0.12, now, out, 900, 100);
        this.noise(0.08, 0.05, now, 'lowpass', 700);
        this.tone(740, 0.35, 'sine', 0.035, now + 0.05, out, 2800);
        break;
      case 'upgrade':
        [523, 659, 880].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.07, now + i * 0.08, out, 2800));
        break;
      case 'sell':
        [880, 660, 440].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.06, now + i * 0.06, out, 2600));
        break;
      case 'error':
        this.tone(150, 0.16, 'square', 0.06, now, out, 500, 120);
        break;
      case 'click':
        this.tone(640, 0.04, 'triangle', 0.035, now, out, 2200);
        break;
      case 'wave':
        this.tone(196, 0.9, 'sawtooth', 0.055, now, out, 620, 196);
        this.tone(294, 0.7, 'triangle', 0.05, now + 0.15, out, 1200);
        this.tone(392, 0.8, 'sine', 0.04, now + 0.3, out, 1600);
        break;
      case 'waveClear':
        [392, 523, 659].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.07, now + i * 0.11, out, 2400));
        break;
      case 'bossWave':
        this.tone(65, 1.8, 'sawtooth', 0.15, now, out, 260, 48);
        this.tone(98, 1.4, 'sine', 0.1, now, out, 400, 65);
        this.noise(1.4, 0.06, now, 'lowpass', 300);
        break;
      case 'bossRoar':
        this.tone(58, 1.2, 'sawtooth', 0.18, now, out, 220, 36);
        this.tone(88, 0.9, 'square', 0.05, now, out, 350, 44);
        this.noise(0.9, 0.08, now, 'lowpass', 400);
        break;
      case 'bossPhase':
        this.tone(120, 0.8, 'sawtooth', 0.11, now, out, 1200, 480);
        this.noise(0.5, 0.09, now, 'bandpass', 900, 1.2);
        break;
      case 'bossDeath':
        this.tone(90, 2.2, 'sine', 0.2, now, out, 320, 28);
        this.noise(2, 0.12, now, 'lowpass', 500);
        [392, 330, 262].forEach((f, i) => this.tone(f, 1, 'triangle', 0.045, now + 0.6 + i * 0.22, out, 1800));
        break;
      case 'summon':
        this.tone(160, 0.5, 'triangle', 0.06, now, out, 900, 500);
        this.tone(240, 0.4, 'sine', 0.05, now + 0.08, out, 1400, 760);
        break;
      case 'shieldBreak':
        this.noise(0.35, 0.13, now, 'highpass', 1800);
        [1600, 1200, 900].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.05, now + i * 0.04, out, 5000));
        break;
      case 'shieldRestore':
        this.tone(400, 0.5, 'sine', 0.05, now, out, 2000, 900);
        this.tone(600, 0.45, 'triangle', 0.03, now + 0.08, out, 2400, 1200);
        break;
      case 'pulseArm':
        this.tone(300, 0.5, 'sine', 0.06, now, out, 2000, 900);
        break;
      case 'pulseReady':
        this.tone(660, 0.5, 'sine', 0.06, now, out, 2600);
        this.tone(990, 0.7, 'sine', 0.05, now + 0.12, out, 3200);
        break;
      case 'pulse':
        this.tone(60, 0.9, 'sine', 0.16, now, out, 300, 28);
        this.noise(0.8, 0.12, now, 'lowpass', 600);
        [880, 1320].forEach((f, i) => this.tone(f, 0.7, 'sine', 0.03, now + 0.06 + i * 0.05, out, 4200));
        break;
      case 'coreHit':
        this.tone(70, 0.45, 'sine', 0.18, now, out, 300, 36);
        this.noise(0.3, 0.1, now, 'lowpass', 500);
        this.tone(320, 0.25, 'square', 0.03, now + 0.05, out, 900, 220);
        break;
      case 'death':
        this.tone(260, 0.18, 'triangle', 0.045, now, out, 1000, 90);
        break;
      case 'win':
        [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.08, now + i * 0.16, out, 3000));
        this.tone(196, 1.6, 'sine', 0.12, now, out, 600);
        break;
      case 'lose':
        [330, 294, 247, 196].forEach((f, i) => this.tone(f, 0.8, 'sine', 0.08, now + i * 0.2, out, 1200));
        this.tone(98, 1.4, 'sine', 0.08, now, out, 300);
        break;
      default:
        break;
    }
  }

  dispose(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.musicPlaying = false;
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
  }
}
