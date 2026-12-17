// RIFTLINE simulation. No DOM access: this engine runs headless for tests.

import {
  BOONS,
  BOONS_BY_ID,
  ENEMIES,
  GAME,
  RESONANCE,
  TOWERS,
  TARGET_MODES,
  towerStats,
  enemyPreviewStats,
  MAX_TIER,
  type AttackKind,
  type BoonDef,
  type BranchId,
  type EnemyDef,
  type EnemyId,
  type MapDef,
  type TargetMode,
  type TowerDef,
  type TowerId,
  type TowerStats,
  type WaveDef,
} from './config';
import { clamp, dist, rng, sampleTrack, smoothstep, type Vec } from './geom';
import type { SfxName } from './audio';

export interface Pad {
  index: number;
  pos: Vec;
  tower: Tower | null;
  seed: number;
}

export interface Tower {
  uid: number;
  type: TowerId;
  pad: number;
  branch: BranchId | null;
  tier: number;
  stats: TowerStats;
  invested: number;
  cooldown: number;
  shardCooldown: number;
  targetMode: TargetMode;
  targetId: number | null;
  aimAngle: number;
  recoil: number;
  flash: number;
  idle: number;
  resonanceLock: number;
}

export interface Enemy {
  id: number;
  type: EnemyId;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  reward: number;
  coreDamage: number;
  pulse: number;
  dist: number;
  lane: number;
  pos: Vec;
  radius: number;
  dead: boolean;
  slowFactor: number;
  slowUntil: number;
  markBonus: number;
  markUntil: number;
  shield: number;
  shieldMax: number;
  shieldDelay: number;
  shieldRegen: number;
  shieldFlash: number;
  hpShowUntil: number;
  hitFlash: number;
  auraFlash: number;
  resonanceFlash: number;
  phase: number;
  summonTimer: number;
  anim: number;
}

export type ProjectileKind = 'arrow' | 'shell' | 'ice' | 'shard';

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  sx: number;
  sy: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  targetId: number | null;
  t: number;
  duration: number;
  arc: number;
  angle: number;
  spin: number;
  damage: number;
  aoe: number;
  armorPierce: number;
  slowFactor: number;
  slowDuration: number;
  splashSlow: number;
  cluster: number;
  clusterDamage: number;
  mark: number;
  markDuration: number;
  towerUid: number;
  dead: boolean;
}

export interface Blast {
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  kind: 'cannon' | 'cluster' | 'ice' | 'pulse' | 'summon' | 'shield';
  seed: number;
}

export interface Beam {
  pts: { x: number; y: number; z: number }[];
  ttl: number;
  maxTtl: number;
  kind: 'lightning' | 'ice' | 'mark';
  seed: number;
}

export interface Floater {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  ttl: number;
  maxTtl: number;
  size: number;
}

export interface PulseField {
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  seed: number;
}

export type FxEvent =
  | { kind: 'impact'; x: number; y: number; z: number; attack: AttackKind; radius: number }
  | { kind: 'death'; x: number; y: number; enemy: EnemyId }
  | { kind: 'mark'; x: number; y: number }
  | { kind: 'resonance'; x: number; y: number }
  | { kind: 'summon'; x: number; y: number }
  | { kind: 'shieldBreak'; x: number; y: number }
  | { kind: 'shieldRestore'; x: number; y: number }
  | { kind: 'upgrade'; x: number; y: number; tower: TowerId }
  | { kind: 'bossPhase'; x: number; y: number; phase: number }
  | { kind: 'coreHit'; x: number; y: number }
  | { kind: 'pulse'; x: number; y: number; radius: number }
  | { kind: 'cache'; x: number; y: number }
  | { kind: 'boon'; x: number; y: number };

/** A supply cache dropped on the battlefield during a day. Click it to claim it. */
export interface Cache {
  id: number;
  x: number;
  y: number;
  kind: 'credits' | 'pulse' | 'core';
  ttl: number;
  maxTtl: number;
}

export interface Notice {
  id: number;
  text: string;
  kind: 'info' | 'good' | 'bad' | 'gold';
  ttl: number;
  maxTtl: number;
}

export interface Announcement {
  title: string;
  subtitle: string;
  boss: boolean;
  ttl: number;
  maxTtl: number;
}

export interface MatchResult {
  mapId: string;
  mapName: string;
  victory: boolean;
  waves: number;
  kills: number;
  creditsEarned: number;
  shards: number;
  stars: number;
  coreHp: number;
  coreMax: number;
  duration: number;
  towers: number;
  resonance: number;
  difficulty: number;
  /** Run highlights shown on the result panel and stored for the Warden's log. */
  furyBest: number;
  caches: number;
  boons: string[];
}

export interface MatchOptions {
  bonusCredits?: number;
  bonusCore?: number;
  pulseRate?: number;
  /** Share of a tower's cost returned on sale. */
  sellRate?: number;
  /** Highest speed setting this run allows (2 by default, 3 when attuned). */
  maxSpeed?: number;
  /** Multiplier on the early-start credit bonus. */
  earlyBonusMult?: number;
  /** Multiplier on wave-clear credits. */
  waveBonus?: number;
  /** Show the wave after next in the preview. */
  waveIntel?: boolean;
}

export interface SelectedTowerView {
  uid: number;
  type: TowerId;
  name: string;
  level: number;
  branch: BranchId | null;
  branchName: string | null;
  tier: number;
  targetMode: TargetMode;
  invested: number;
  sellValue: number;
  stats: TowerStats;
  maxed: boolean;
  upgrades: {
    branch: BranchId;
    branchName: string;
    title: string;
    cost: number;
    description: string;
    canAfford: boolean;
    /** DPS before and after this upgrade, with boons applied. */
    dps: number;
    nextDps: number;
  }[];
}

export interface WavePreviewGroup {
  type: EnemyId;
  name: string;
  count: number;
}

export interface WavePreview {
  index: number;
  name: string;
  boss: boolean;
  groups: WavePreviewGroup[];
}

export interface GameSnapshot {
  phase: Game['phase'];
  paused: boolean;
  speed: number;
  autoStart: boolean;
  wave: number;
  maxWaves: number;
  wavesCleared: number;
  credits: number;
  coreHp: number;
  coreMax: number;
  waveActive: boolean;
  prepRemaining: number;
  earlyBonus: number;
  nextWave: WavePreview | null;
  /** The wave currently on the road (only used by the HUD once it is the final day). */
  activeWave: WavePreview | null;
  buildType: TowerId | null;
  selected: SelectedTowerView | null;
  pulse: { charge: number; max: number; ready: boolean; armed: boolean };
  boss: { hp: number; max: number; shield: number; maxShield: number; phase: number } | null;
  notices: Notice[];
  announcement: Announcement | null;
  canAfford: Record<TowerId, boolean>;
  stats: { kills: number; leaks: number; resonance: number; creditsEarned: number; towers: number };
  result: MatchResult | null;
  duration: number;
  aliveEnemies: number;
  queuedEnemies: number;
  maxSpeed: number;
  nextWave2: WavePreview | null;
  /** 1 = high noon, 0 = deep night. Drives the sky and enemy speed. */
  light: number;
  dayPhase: 'morning' | 'day' | 'dusk' | 'night';
  /** Extra enemy speed at the current light level (0..GAME.nightSpeedBonus). */
  nightBoost: number;
  boons: string[];
  boonChoices: BoonDef[];
  caches: { id: number; x: number; y: number; kind: Cache['kind']; ttl: number; maxTtl: number }[];
  /** Kill streak inside one day. */
  fury: { streak: number; timer: number; window: number; next: number; best: number };
}

interface SpawnItem {
  t: number;
  type: EnemyId;
}

function buildSpawnQueue(def: WaveDef): SpawnItem[] {
  const queue: SpawnItem[] = [];
  if (def.boss) queue.push({ t: 0, type: 'boss' });
  for (const group of def.groups) {
    for (let i = 0; i < group.count; i++) {
      queue.push({ t: group.delay + i * group.gap, type: group.type });
    }
  }
  queue.sort((a, b) => a.t - b.t);
  return queue;
}

/** Plain JSON snapshot of a battle in progress, so a run can resume after a reload. */
export interface GameRunState {
  v: 1;
  phase: 'prep' | 'wave';
  time: number;
  wave: number;
  wavesCleared: number;
  credits: number;
  coreHp: number;
  coreMax: number;
  speed: number;
  autoStart: boolean;
  light: number;
  prepRemaining: number;
  prepDawn: number;
  duskBonus: number;
  lightCue: number;
  settling: boolean;
  waveElapsed: number;
  spawnIndex: number;
  cacheTimer: number;
  pulseCharge: number;
  pulseAnnounced: boolean;
  boons: string[];
  boonChoices: string[];
  caches: Cache[];
  fury: number;
  furyTimer: number;
  furyNext: number;
  furyBest: number;
  stats: { kills: number; leaks: number; resonance: number; creditsEarned: number; towers: number; damage: number; pulseUses: number; caches: number };
  enemies: Enemy[];
  towers: {
    uid: number;
    type: TowerId;
    pad: number;
    branch: BranchId | null;
    tier: number;
    invested: number;
    cooldown: number;
    shardCooldown: number;
    targetMode: TargetMode;
    aimAngle: number;
    idle: number;
  }[];
  fields: PulseField[];
  nextEnemyId: number;
  nextTowerId: number;
  nextProjectileId: number;
  nextNoticeId: number;
  nextCacheId: number;
  lastResonanceFx: number;
}

function angleLerp(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class Game {
  readonly map: MapDef;
  readonly options: MatchOptions;

  phase: 'prep' | 'wave' | 'won' | 'lost' = 'prep';
  paused = false;
  speed = 1;
  autoStart = false;
  time = 0;
  wave = 0;
  wavesCleared = 0;
  credits: number = GAME.startingCredits;
  coreHp: number = GAME.coreHealth;
  coreMax: number = GAME.coreHealth;

  enemies: Enemy[] = [];
  towers: Tower[] = [];
  pads: Pad[] = [];
  projectiles: Projectile[] = [];
  blasts: Blast[] = [];
  beams: Beam[] = [];
  floaters: Floater[] = [];
  fields: PulseField[] = [];
  fx: FxEvent[] = [];

  pulse = { charge: 0, max: GAME.pulseMax, armed: false };
  prepRemaining: number = GAME.preWaveTime;
  buildType: TowerId | null = null;
  selectedUid: number | null = null;
  hoverPad = -1;
  invalidFlash: { x: number; y: number; ttl: number } | null = null;
  shake = 0;
  /** 0 disables camera shake (settings toggle). */
  shakeScale = 1;
  coreFlash = 0;
  notices: Notice[] = [];
  announcement: Announcement | null = null;
  light = 1;
  boons: string[] = [];
  boonChoices: BoonDef[] = [];
  caches: Cache[] = [];
  fury = 0;
  furyTimer = 0;
  furyNext: number = GAME.furyStep;
  furyBest = 0;

  stats = { kills: 0, leaks: 0, resonance: 0, creditsEarned: 0, towers: 0, damage: 0, pulseUses: 0, caches: 0 };
  result: MatchResult | null = null;

  private audioQueue: SfxName[] = [];
  private spawnQueue: SpawnItem[] = [];
  private spawnIndex = 0;
  private waveElapsed = 0;
  private nextEnemyId = 1;
  private nextTowerId = 1;
  private nextProjectileId = 1;
  private noticeId = 0;
  private rand: () => number;
  private lastResonanceFx = -10;
  private pulseAnnounced = false;
  private prepDawn = 1;
  private settling = false;
  private lightCue = 0;
  private duskBonus = 0;
  private cacheTimer = 10;
  private nextCacheId = 1;
  private boon = { damage: 1, rate: 1, range: 1, credits: 1, pulse: 1, chillVuln: 0, night: true, interest: 0, dayBonus: 1 };

  constructor(map: MapDef, options: MatchOptions = {}) {
    this.map = map;
    this.options = options;
    this.rand = rng(map.seed ^ 0x9e3779b9);
    this.pads = map.pads.map((pos, index) => ({
      index,
      pos,
      tower: null,
      seed: Math.floor(this.rand() * 100000),
    }));
    this.coreMax = GAME.coreHealth + (options.bonusCore ?? 0);
    this.coreHp = this.coreMax;
    this.credits = GAME.startingCredits + (options.bonusCredits ?? 0);
    this.stats.creditsEarned = 0;
    this.boonChoices = this.rollBoons(3);
    this.notify(`Hold the core through ${GAME.maxWaves} days.`, 'info');
  }

  // ---------------------------------------------------------------- boons & light

  private rollBoons(count: number): BoonDef[] {
    const pool = BOONS.filter((b) => !this.boons.includes(b.id));
    const out: BoonDef[] = [];
    while (out.length < count && pool.length > 0) {
      const i = Math.floor(this.rand() * pool.length);
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }

  private recomputeBoons(): void {
    const has = (id: string) => this.boons.includes(id);
    const b = { damage: 1, rate: 1, range: 1, credits: 1, pulse: 1, chillVuln: 0, night: true, interest: 0, dayBonus: 1 };
    if (has('honed')) b.damage *= 1.12;
    if (has('rhythm')) b.rate *= 1.1;
    if (has('farsight')) b.range *= 1.1;
    if (has('warchest')) b.credits *= 1.15;
    if (has('wellspring')) b.pulse *= 1.3;
    if (has('tithe')) b.interest = Math.max(b.interest, 0.09);
    if (has('deepcold')) b.chillVuln += 0.14;
    if (has('lantern')) b.night = false;
    if (has('glass')) {
      b.range *= 1.22;
      b.damage *= 1.08;
    }
    if (has('bounty')) b.dayBonus *= 1.3;
    if (has('overdrive')) {
      b.damage *= 1.18;
      b.rate *= 1.12;
    }
    if (has('starlit')) b.damage *= 1.14;
    if (has('goldrush')) {
      b.credits *= 1.3;
      b.dayBonus *= 1.15;
    }
    this.boon = b;
    for (const t of this.towers) this.refreshTowerStats(t);
  }

  private refreshTowerStats(tower: Tower): void {
    const base = towerStats(TOWERS[tower.type], tower.branch, tower.tier);
    tower.stats = {
      ...base,
      damage: base.damage * this.boon.damage,
      fireRate: base.fireRate * this.boon.rate,
      range: base.range * this.boon.range,
    };
  }

  pickBoon(id: string): boolean {
    if (this.phase === 'won' || this.phase === 'lost') return false;
    if (!this.boonChoices.some((b) => b.id === id)) return false;
    const def = BOONS_BY_ID[id];
    if (!def) return false;
    this.boons.push(id);
    if (id === 'aegis') {
      this.coreMax += 3;
      this.coreHp = Math.min(this.coreMax, this.coreHp + 3);
    }
    if (id === 'starlit') {
      this.coreMax += 2;
      this.coreHp = Math.min(this.coreMax, this.coreHp + 2);
      this.duskBonus += 5;
    }
    this.recomputeBoons();
    this.boonChoices = [];
    this.announce(`Boon: ${def.name}`, def.blurb, false);
    this.notify(`Boon taken — ${def.name}`, 'gold');
    this.fx.push({ kind: 'boon', x: this.map.core.x, y: this.map.core.y });
    this.audioQueue.push('pick');
    return true;
  }

  /** Leave the dawn draft untouched. The run goes on without a boon. */
  skipBoon(): boolean {
    if (this.phase === 'won' || this.phase === 'lost') return false;
    if (this.boonChoices.length === 0) return false;
    this.boonChoices = [];
    this.notify('Boon skipped — no blessing this dawn', 'info');
    return true;
  }

  /** A streak that runs out of time resets to zero. */
  private breakFury(): void {
    this.fury = 0;
    this.furyTimer = 0;
    this.furyNext = GAME.furyStep;
  }

  private addFury(e: Enemy): void {
    this.fury += e.type === 'boss' ? 5 : 1;
    this.furyTimer = GAME.furyWindow;
    this.furyBest = Math.max(this.furyBest, this.fury);
    while (this.fury >= this.furyNext) {
      const bonus = Math.round((GAME.furyRewardBase + this.wave * GAME.furyRewardPerDay) * this.map.rewardMod);
      this.addCredits(bonus);
      this.furyNext += GAME.furyStep;
      this.floaters.push({
        x: e.pos.x,
        y: e.pos.y,
        z: 2.1,
        text: `FURY ×${this.fury}  +${bonus}`,
        color: '#ffb867',
        ttl: 1.5,
        maxTtl: 1.5,
        size: 15,
      });
      this.notify(`Rift Fury ×${this.fury} · +${bonus} credits`, 'gold');
      this.fx.push({ kind: 'resonance', x: e.pos.x, y: e.pos.y });
      this.audioQueue.push('fury');
    }
  }

  get dayDuration(): number {
    return GAME.daySecondsBase + GAME.daySecondsPerDay * Math.max(1, this.wave) + this.duskBonus;
  }

  get nightBoost(): number {
    if (!this.boon.night) return 0;
    return GAME.nightSpeedBonus * clamp((0.55 - this.light) / 0.55, 0, 1);
  }

  get dayPhase(): GameSnapshot['dayPhase'] {
    if (this.light > 0.74) return 'morning';
    if (this.light > 0.44) return 'day';
    if (this.light > 0.17) return 'dusk';
    return 'night';
  }

  private updateLight(dt: number): void {
    if (this.phase === 'prep') {
      // Dawn: the sun climbs back up before each new day.
      this.prepDawn = Math.min(1, this.prepDawn + dt / 4);
      this.light = 0.3 + 0.7 * smoothstep(this.prepDawn);
    } else if (this.phase === 'wave') {
      if (this.settling) return;
      const p = clamp(this.waveElapsed / this.dayDuration, 0, 1);
      this.light = Math.max(0.22, 1 - 0.78 * p);
      if (this.lightCue < 1 && this.light <= 0.5) {
        this.lightCue = 1;
        this.audioQueue.push('dusk');
      }
      if (this.lightCue < 2 && this.light <= 0.3) {
        this.lightCue = 2;
        this.audioQueue.push('night');
      }
    }
  }

  // ---------------------------------------------------------------- caches

  private spawnCache(): void {
    if (this.caches.length >= 2) return;
    const track = this.map.track;
    const b = this.map.bounds;
    for (let tries = 0; tries < 16; tries++) {
      const along = 3 + this.rand() * Math.max(1, track.total - 6);
      const s = sampleTrack(track, along);
      const side = (this.rand() < 0.5 ? -1 : 1) * (1.55 + this.rand() * 0.55);
      const x = s.x + s.nx * side;
      const y = s.y + s.ny * side;
      if (x < b.x0 + 1 || x > b.x1 - 1 || y < b.y0 + 1 || y > b.y1 - 1) continue;
      if (this.caches.some((c) => Math.hypot(c.x - x, c.y - y) < 4)) continue;
      const roll = this.rand();
      const kind: Cache['kind'] = roll < 0.62 ? 'credits' : roll < 0.9 ? 'pulse' : 'core';
      this.caches.push({ id: this.nextCacheId++, x, y, kind, ttl: GAME.cacheTtl, maxTtl: GAME.cacheTtl });
      return;
    }
  }

  private updateCaches(dt: number): void {
    for (const c of this.caches) c.ttl -= dt;
    this.caches = this.caches.filter((c) => c.ttl > 0);
  }

  private collectCache(c: Cache): void {
    const idx = this.caches.indexOf(c);
    if (idx < 0) return;
    this.caches.splice(idx, 1);
    this.stats.caches += 1;
    if (c.kind === 'credits') {
      const amount = Math.round((55 + this.wave * 12) * this.map.rewardMod);
      this.addCredits(amount);
      this.floaters.push({ x: c.x, y: c.y, z: 1.4, text: `+${amount}`, color: '#ffe08a', ttl: 1.4, maxTtl: 1.4, size: 16 });
      this.notify(`Supply cache: +${amount} credits`, 'gold');
    } else if (c.kind === 'pulse') {
      this.addPulseCharge(45);
      this.floaters.push({ x: c.x, y: c.y, z: 1.4, text: 'PULSE +45', color: '#9ff5ff', ttl: 1.4, maxTtl: 1.4, size: 14 });
      this.notify('Supply cache: Core Pulse charged', 'good');
    } else {
      this.coreMax += 1;
      this.coreHp = Math.min(this.coreMax, this.coreHp + 2);
      this.floaters.push({ x: c.x, y: c.y, z: 1.4, text: 'CORE +1', color: '#ffb3a7', ttl: 1.4, maxTtl: 1.4, size: 14 });
      this.notify('Supply cache: core repaired', 'good');
    }
    this.fx.push({ kind: 'cache', x: c.x, y: c.y });
    this.audioQueue.push('boon');
  }

  // ---------------------------------------------------------------- economy

  private addCredits(amount: number): void {
    if (amount <= 0) return;
    this.credits += amount;
    this.stats.creditsEarned += amount;
  }

  get earlyBonus(): number {
    if (this.phase !== 'prep' || this.prepRemaining <= 0) return 0;
    const mult = this.options.earlyBonusMult ?? 1;
    const cap = Math.round(GAME.earlyBonusCap * mult);
    return Math.min(cap, Math.ceil(this.prepRemaining * GAME.earlyBonusPerSecond * mult));
  }

  get sellRate(): number {
    return this.options.sellRate ?? GAME.sellRate;
  }

  get nextWaveDef(): WaveDef | null {
    if (this.phase === 'won' || this.phase === 'lost') return null;
    return this.map.waves[this.wave] ?? null;
  }

  // ---------------------------------------------------------------- commands

  setSpeed(speed: number): void {
    const max = this.options.maxSpeed ?? 2;
    this.speed = speed >= 3 && max >= 3 ? 3 : speed === 2 ? 2 : 1;
  }

  togglePause(): void {
    if (this.phase === 'won' || this.phase === 'lost') return;
    this.paused = !this.paused;
  }

  setAutoStart(value: boolean): void {
    this.autoStart = value;
  }

  setBuildType(type: TowerId | null): void {
    if (this.phase === 'won' || this.phase === 'lost') return;
    this.buildType = type;
    this.pulse.armed = false;
    if (type) this.selectedUid = null;
    this.hoverPad = -1;
  }

  selectTower(uid: number | null): void {
    this.selectedUid = uid;
    if (uid !== null && !this.towers.some((t) => t.uid === uid)) this.selectedUid = null;
    if (uid !== null) this.buildType = null;
  }

  selectPadByUid(pad: number): void {
    const p = this.pads[pad];
    if (!p) return;
    if (p.tower) this.selectTower(p.tower.uid);
    else this.selectTower(null);
  }

  setTargeting(uid: number, mode: TargetMode): void {
    const t = this.towers.find((x) => x.uid === uid);
    if (!t) return;
    if (!TARGET_MODES.some((m) => m.id === mode)) return;
    t.targetMode = mode;
  }

  armPulse(): void {
    if (this.paused) return;
    if (this.phase !== 'wave') {
      this.notify('Core Pulse can only be used during a day.', 'bad');
      this.audioQueue.push('error');
      return;
    }
    if (this.pulse.charge < this.pulse.max) return;
    this.pulse.armed = true;
    this.buildType = null;
    this.audioQueue.push('pulseArm');
  }

  cancelPulse(): void {
    this.pulse.armed = false;
  }

  startWave(manual = true): void {
    if (this.phase !== 'prep') return;
    if (this.wave >= GAME.maxWaves) return;
    if (manual) {
      const bonus = this.earlyBonus;
      if (bonus > 0) {
        this.addCredits(bonus);
        this.notify(`Early start bonus +${bonus} credits`, 'gold');
      }
    }
    this.prepRemaining = 0;
    this.wave += 1;
    this.phase = 'wave';
    this.waveElapsed = 0;
    this.settling = false;
    this.lightCue = 0;
    this.cacheTimer = 7 + this.rand() * 5;
    // An unpicked boon is left behind: the draft belongs to the dawn, not the fight.
    this.boonChoices = [];
    const def = this.map.waves[this.wave - 1];
    this.spawnQueue = buildSpawnQueue(def);
    this.spawnIndex = 0;
    this.announce(`Day ${this.wave}`, def.name, def.boss);
    this.audioQueue.push(def.boss ? 'bossWave' : 'wave');
    this.shake = Math.max(this.shake, def.boss ? 0.55 : 0.12);
  }

  // ---------------------------------------------------------------- input

  hoverAt(x: number, y: number): void {
    let best = -1;
    let bestDist = 1.05;
    for (const pad of this.pads) {
      const d = dist(pad.pos, { x, y });
      if (d < bestDist) {
        bestDist = d;
        best = pad.index;
      }
    }
    this.hoverPad = best;
  }

  tapAt(x: number, y: number): void {
    if (this.phase === 'won' || this.phase === 'lost' || this.paused) return;
    if (this.pulse.armed) {
      this.firePulseAt(x, y);
      return;
    }
    for (const c of this.caches) {
      if (Math.hypot(c.x - x, c.y - y) < 0.8) {
        this.collectCache(c);
        return;
      }
    }
    let pad: Pad | undefined = this.pads[this.hoverPad];
    if (!pad || dist(pad.pos, { x, y }) > 1.05) {
      let bestDist = 1.05;
      pad = this.pads.find((p) => {
        const d = dist(p.pos, { x, y });
        if (d < bestDist) {
          bestDist = d;
          return true;
        }
        return false;
      });
    }
    if (this.buildType) {
      if (pad) {
        this.placeTower(pad.index, this.buildType);
      } else {
        this.invalidFeedback(x, y, 'Towers need a stone pad.');
      }
      return;
    }
    if (pad) {
      if (pad.tower) this.selectTower(pad.tower.uid);
      else this.selectTower(null);
    } else {
      this.selectTower(null);
    }
  }

  private invalidFeedback(x: number, y: number, message: string): void {
    this.invalidFlash = { x, y, ttl: 0.9 };
    this.notify(message, 'bad');
    this.audioQueue.push('error');
  }

  // ---------------------------------------------------------------- towers

  towerPosition(tower: Tower): Vec {
    return this.pads[tower.pad].pos;
  }

  placeTower(padIndex: number, type: TowerId): boolean {
    if (this.phase === 'won' || this.phase === 'lost') return false;
    const pad = this.pads[padIndex];
    if (!pad || pad.tower) {
      const at = pad ? pad.pos : { x: 0, y: 0 };
      this.invalidFeedback(at.x, at.y, pad?.tower ? 'That pad is occupied.' : 'Invalid build location.');
      return false;
    }
    const def = TOWERS[type];
    if (this.credits < def.cost) {
      this.notify(`Need ${def.cost - this.credits} more credits for ${def.name}.`, 'bad');
      this.audioQueue.push('error');
      return false;
    }
    this.credits -= def.cost;
    const tower: Tower = {
      uid: this.nextTowerId++,
      type,
      pad: padIndex,
      branch: null,
      tier: 0,
      stats: towerStats(def, null, 0),
      invested: def.cost,
      cooldown: 0.2,
      shardCooldown: 0,
      targetMode: 'first',
      targetId: null,
      aimAngle: 0,
      recoil: 0,
      flash: 0,
      idle: this.rand() * Math.PI * 2,
      resonanceLock: 0,
    };
    tower.shardCooldown = tower.stats.shardInterval > 0 ? tower.stats.shardInterval * 0.5 : 0;
    pad.tower = tower;
    this.towers.push(tower);
    this.refreshTowerStats(tower);
    this.stats.towers += 1;
    this.buildType = null;
    this.selectTower(tower.uid);
    this.fx.push({ kind: 'upgrade', x: pad.pos.x, y: pad.pos.y, tower: type });
    this.audioQueue.push('place');
    return true;
  }

  upgradeTower(uid: number, branch: BranchId): boolean {
    if (this.phase === 'won' || this.phase === 'lost') return false;
    const tower = this.towers.find((t) => t.uid === uid);
    if (!tower) return false;
    const def = TOWERS[tower.type];
    if (tower.tier >= MAX_TIER) return false;
    if (tower.branch && tower.branch !== branch) {
      this.notify(`${def.name} is already committed to ${tower.branch === 'A' ? def.branches[0].name : def.branches[1].name}.`, 'bad');
      this.audioQueue.push('error');
      return false;
    }
    const b = def.branches.find((x) => x.id === branch);
    if (!b) return false;
    const tierDef = b.tiers[tower.tier];
    if (!tierDef) return false;
    if (this.credits < tierDef.cost) {
      this.notify(`Need ${tierDef.cost - this.credits} more credits.`, 'bad');
      this.audioQueue.push('error');
      return false;
    }
    this.credits -= tierDef.cost;
    tower.invested += tierDef.cost;
    tower.branch = branch;
    tower.tier += 1;
    this.refreshTowerStats(tower);
    const pos = this.towerPosition(tower);
    this.fx.push({ kind: 'upgrade', x: pos.x, y: pos.y, tower: tower.type });
    this.floaters.push({
      x: pos.x,
      y: pos.y,
      z: 2.4,
      text: tierDef.name,
      color: '#ffe3a3',
      ttl: 1.6,
      maxTtl: 1.6,
      size: 13,
    });
    this.audioQueue.push('upgrade');
    this.notify(`${b.name} → ${tierDef.name}`, 'good');
    return true;
  }

  sellTower(uid: number): boolean {
    if (this.phase === 'won' || this.phase === 'lost') return false;
    const idx = this.towers.findIndex((t) => t.uid === uid);
    if (idx < 0) return false;
    const tower = this.towers[idx];
    const pad = this.pads[tower.pad];
    const refund = Math.floor(tower.invested * this.sellRate);
    this.addCredits(refund);
    pad.tower = null;
    this.towers.splice(idx, 1);
    if (this.selectedUid === uid) this.selectedUid = null;
    this.floaters.push({
      x: pad.pos.x,
      y: pad.pos.y,
      z: 1.6,
      text: `+${refund}`,
      color: '#ffd166',
      ttl: 1.2,
      maxTtl: 1.2,
      size: 15,
    });
    this.audioQueue.push('sell');
    this.notify(`Sold ${TOWERS[tower.type].name} for ${refund} credits`, 'gold');
    return true;
  }

  // ---------------------------------------------------------------- pulse

  firePulseAt(x: number, y: number): void {
    if (this.pulse.charge < this.pulse.max || this.phase !== 'wave' || this.paused) return;
    const b = this.map.bounds;
    if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) {
      this.notify('Aim inside the battlefield.', 'bad');
      this.audioQueue.push('error');
      return;
    }
    this.pulse.charge = 0;
    this.pulse.armed = false;
    this.pulseAnnounced = false;
    this.fields.push({
      x,
      y,
      radius: GAME.pulseRadius,
      ttl: GAME.pulseDuration,
      maxTtl: GAME.pulseDuration,
      seed: Math.floor(this.rand() * 100000),
    });
    this.blasts.push({ x, y, radius: GAME.pulseRadius, ttl: 0.9, maxTtl: 0.9, kind: 'pulse', seed: 1 });
    this.fx.push({ kind: 'pulse', x, y, radius: GAME.pulseRadius });
    this.stats.pulseUses += 1;
    this.shake = Math.max(this.shake, 0.25);
    this.audioQueue.push('pulse');
    this.notify('Core Pulse unleashed', 'good');
  }

  private addPulseCharge(amount: number): void {
    if (this.pulse.charge >= this.pulse.max) return;
    this.pulse.charge = Math.min(this.pulse.max, this.pulse.charge + amount);
    if (this.pulse.charge >= this.pulse.max && !this.pulseAnnounced) {
      this.pulseAnnounced = true;
      this.notify('Core Pulse ready — press Q, then aim.', 'gold');
      this.audioQueue.push('pulseReady');
    }
  }

  // ---------------------------------------------------------------- notices

  notify(text: string, kind: Notice['kind'] = 'info'): void {
    this.notices.push({ id: ++this.noticeId, text, kind, ttl: 4, maxTtl: 4 });
    if (this.notices.length > 5) this.notices.shift();
  }

  private announce(title: string, subtitle: string, boss: boolean): void {
    this.announcement = {
      title,
      subtitle,
      boss,
      ttl: boss ? 4.6 : 3,
      maxTtl: boss ? 4.6 : 3,
    };
  }

  // ---------------------------------------------------------------- update

  /**
   * Advance the battle. Speed runs the same fixed step once per level, so 2× is
   * truly 2× for movement, spawns, attack rate, cooldowns, projectiles and light.
   */
  update(rawDt: number): void {
    if (this.paused || this.phase === 'won' || this.phase === 'lost') return;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (dt <= 0) return;
    const steps = Math.max(1, Math.min(4, Math.round(this.speed)));
    for (let i = 0; i < steps; i++) {
      const phase: string = this.phase;
      if (this.paused || phase === 'won' || phase === 'lost') break;
      this.step(dt);
    }
  }

  private step(dt: number): void {
    this.time += dt;
    this.tickEffects(dt);
    this.updateLight(dt);

    if (this.settling) {
      // Last enemy down: the sun drops fast, stars come out, then the day ends.
      this.light = Math.max(0.03, this.light - dt * 0.8);
      if (this.lightCue < 2 && this.light <= 0.24) {
        this.lightCue = 2;
        this.audioQueue.push('night');
      }
      if (this.light <= 0.032) this.finishDay();
    }

    if (this.phase === 'prep') {
      // Dawn waits while a boon is on offer: pick one or skip it, and the countdown resumes.
      if (this.boonChoices.length === 0 && this.prepRemaining > 0) {
        this.prepRemaining = Math.max(0, this.prepRemaining - dt);
      }
      if (this.autoStart && this.boonChoices.length === 0 && this.prepRemaining <= 0) {
        this.startWave(false);
      }
    }

    if (this.phase === 'wave') {
      this.waveElapsed += dt;
      while (this.spawnIndex < this.spawnQueue.length && this.spawnQueue[this.spawnIndex].t <= this.waveElapsed) {
        this.spawnEnemy(this.spawnQueue[this.spawnIndex].type, this.wave);
        this.spawnIndex++;
      }
      if (this.caches.length < 2) {
        this.cacheTimer -= dt;
        if (this.cacheTimer <= 0) {
          this.spawnCache();
          this.cacheTimer = GAME.cacheMin + this.rand() * (GAME.cacheMax - GAME.cacheMin);
        }
      }
      this.updateCaches(dt);
      this.updateEnemies(dt);
      if (this.phase !== 'wave') return;
      this.updateTowers(dt);
      this.updateProjectiles(dt);
      this.updateFields(dt);
      this.enemies = this.enemies.filter((e) => !e.dead);
      this.checkWaveComplete();
    }
  }

  private tickEffects(dt: number): void {
    for (const n of this.notices) n.ttl -= dt;
    this.notices = this.notices.filter((n) => n.ttl > 0);
    if (this.announcement) {
      this.announcement.ttl -= dt;
      if (this.announcement.ttl <= 0) this.announcement = null;
    }
    for (const f of this.floaters) {
      f.ttl -= dt;
      f.z += dt * 0.75;
    }
    this.floaters = this.floaters.filter((f) => f.ttl > 0);
    for (const b of this.blasts) b.ttl -= dt;
    this.blasts = this.blasts.filter((b) => b.ttl > 0);
    for (const b of this.beams) b.ttl -= dt;
    this.beams = this.beams.filter((b) => b.ttl > 0);
    if (this.invalidFlash) {
      this.invalidFlash.ttl -= dt;
      if (this.invalidFlash.ttl <= 0) this.invalidFlash = null;
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.coreFlash = Math.max(0, this.coreFlash - dt * 1.1);
    if (this.fury > 0) {
      this.furyTimer -= dt;
      if (this.furyTimer <= 0) this.breakFury();
    }
    if (this.fx.length > 260) this.fx.splice(0, this.fx.length - 260);
  }

  private spawnEnemy(type: EnemyId, wave: number, atDist?: number): Enemy {
    const def = ENEMIES[type];
    const isBoss = type === 'boss';
    const preview = enemyPreviewStats(type, wave, this.map);
    const maxHp = preview.hp;
    const start = atDist ?? (type === 'sprinter' ? -this.rand() * 0.4 : -this.rand() * 0.2);
    const lane = isBoss ? 0 : (this.rand() - 0.5) * 0.46;
    const e: Enemy = {
      id: this.nextEnemyId++,
      type,
      hp: maxHp,
      maxHp,
      armor: preview.armor,
      speed: preview.speed,
      reward: preview.reward,
      coreDamage: def.coreDamage,
      pulse: def.pulse,
      dist: start,
      lane,
      pos: { x: 0, y: 0 },
      radius: def.radius,
      dead: false,
      slowFactor: 0,
      slowUntil: 0,
      markBonus: 0,
      markUntil: 0,
      shield: def.shield ?? 0,
      shieldMax: def.shield ?? 0,
      shieldDelay: 0,
      shieldRegen: def.shieldRegen ?? 0,
      shieldFlash: 0,
      hpShowUntil: 0,
      hitFlash: 0,
      auraFlash: 0,
      resonanceFlash: 0,
      phase: 1,
      summonTimer: isBoss ? 11 : 0,
      anim: this.rand() * Math.PI * 2,
    };
    const s = sampleTrack(this.map.track, Math.max(0, e.dist));
    e.pos = { x: s.x + s.nx * e.lane, y: s.y + s.ny * e.lane };
    this.enemies.push(e);
    if (isBoss) {
      this.announce('The Rift Guardian', 'Shielded. Summoning. Awakened.', true);
      this.notify('The Guardian raises its ward — break the shield.', 'bad');
      this.blasts.push({ x: e.pos.x, y: e.pos.y, radius: 2.2, ttl: 1.1, maxTtl: 1.1, kind: 'summon', seed: 7 });
      this.audioQueue.push('bossRoar');
      this.shake = Math.max(this.shake, 0.6);
    }
    return e;
  }

  private updateEnemies(dt: number): void {
    const track = this.map.track;
    for (const e of [...this.enemies]) {
      if (e.dead) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
      e.auraFlash = Math.max(0, e.auraFlash - dt * 3);
      e.resonanceFlash = Math.max(0, e.resonanceFlash - dt * 2.5);
      e.shieldFlash = Math.max(0, e.shieldFlash - dt * 3);
      e.anim += dt * (e.type === 'sprinter' ? 11 : e.type === 'boss' ? 2.2 : 6);
      if (e.type === 'boss') this.updateBoss(e, dt);

      const chill = this.time < e.slowUntil ? e.slowFactor * (e.type === 'boss' ? 0.5 : 1) : 0;
      let pulse = 0;
      for (const f of this.fields) {
        if (Math.hypot(e.pos.x - f.x, e.pos.y - f.y) <= f.radius) {
          pulse = GAME.pulseSlow * (e.type === 'boss' ? 0.5 : 1);
        }
      }
      const slow = 1 - Math.max(chill, pulse);
      let speed = e.speed;
      // Nightfall: the rift quickens as the light drains away.
      speed *= 1 + this.nightBoost;
      if (e.type === 'boss') {
        speed *= e.phase === 1 ? 1 : e.phase === 2 ? 1.15 : 1.32;
      }
      e.dist += speed * slow * dt;
      const s = sampleTrack(track, Math.max(0, e.dist));
      e.pos = { x: s.x + s.nx * e.lane, y: s.y + s.ny * e.lane };

      if (e.dist >= track.total - 0.45) {
        this.reachCore(e);
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private updateBoss(e: Enemy, dt: number): void {
    const def = ENEMIES.boss;
    if (e.shield <= 0) {
      e.shieldDelay -= dt;
      if (e.shieldDelay <= 0 && e.shieldMax > 0) {
        e.shield = Math.round(e.shieldMax * (e.phase === 3 ? 0.45 : 0.55));
        e.shieldFlash = 0.5;
        this.fx.push({ kind: 'shieldRestore', x: e.pos.x, y: e.pos.y });
        this.audioQueue.push('shieldRestore');
      }
    } else if (e.shield < e.shieldMax) {
      e.shield = Math.min(e.shieldMax, e.shield + (def.shieldRegen ?? 0) * dt * 0.35);
    }

    const ratio = e.hp / e.maxHp;
    const nextPhase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (nextPhase > e.phase) {
      e.phase = nextPhase;
      e.shield = Math.round(e.shieldMax * (nextPhase === 2 ? 0.5 : 0.35));
      e.shieldDelay = 0;
      e.shieldFlash = 0.6;
      this.summonBossAdds(e, nextPhase);
      this.fx.push({ kind: 'bossPhase', x: e.pos.x, y: e.pos.y, phase: nextPhase });
      this.floaters.push({
        x: e.pos.x,
        y: e.pos.y,
        z: 2.8,
        text: nextPhase === 2 ? 'WARD SURGE' : 'ENRAGED',
        color: nextPhase === 2 ? '#9fdcff' : '#ff9a6a',
        ttl: 2,
        maxTtl: 2,
        size: 18,
      });
      this.notify(nextPhase === 2 ? 'The Guardian hardens its ward!' : 'The Guardian is enraged!', 'bad');
      this.audioQueue.push('bossPhase');
      this.shake = Math.max(this.shake, 0.4);
    }

    e.summonTimer -= dt;
    if (e.summonTimer <= 0) {
      e.summonTimer = e.phase === 1 ? 12 : e.phase === 2 ? 9.5 : 7.5;
      this.summonBossAdds(e, e.phase);
    }
  }

  private summonBossAdds(e: Enemy, phase: number): void {
    const types: EnemyId[] =
      phase === 1 ? ['grunt', 'grunt', 'grunt'] : phase === 2 ? ['sprinter', 'grunt', 'grunt'] : ['bulwark', 'sprinter', 'sprinter'];
    types.forEach((type, i) => {
      const spawn = this.spawnEnemy(type, this.wave, Math.max(0.5, e.dist - 0.8 - i * 0.25));
      spawn.lane = (i - 1) * 0.28;
    });
    this.blasts.push({ x: e.pos.x, y: e.pos.y, radius: 1.4, ttl: 0.7, maxTtl: 0.7, kind: 'summon', seed: Math.floor(this.rand() * 999) });
    this.fx.push({ kind: 'summon', x: e.pos.x, y: e.pos.y });
    const s = sampleTrack(this.map.track, Math.max(0.5, e.dist - 0.9));
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2;
      this.blasts.push({
        x: s.x + Math.cos(angle) * 0.5,
        y: s.y + Math.sin(angle) * 0.5,
        radius: 0.6,
        ttl: 0.5,
        maxTtl: 0.5,
        kind: 'summon',
        seed: i,
      });
    }
    this.audioQueue.push('summon');
  }

  private reachCore(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    this.stats.leaks += 1;
    this.coreHp = Math.max(0, this.coreHp - e.coreDamage);
    this.coreFlash = 1;
    this.shake = Math.max(this.shake, e.type === 'boss' ? 1 : 0.45);
    this.fx.push({ kind: 'coreHit', x: e.pos.x, y: e.pos.y });
    this.audioQueue.push('coreHit');
    this.floaters.push({
      x: this.map.core.x,
      y: this.map.core.y,
      z: 2.6,
      text: `-${e.coreDamage}`,
      color: '#ff7566',
      ttl: 1.3,
      maxTtl: 1.3,
      size: 20,
    });
    if (e.type === 'boss') {
      this.notify('The Guardian reached the core!', 'bad');
    } else if (this.coreHp > 0 && this.coreHp <= 5 && this.coreHp % 3 === 0) {
      this.notify(`Core critical — ${this.coreHp} integrity left`, 'bad');
    }
    if (this.coreHp <= 0) this.lose();
  }

  private updateTowers(dt: number): void {
    for (const tower of this.towers) {
      tower.cooldown -= dt;
      tower.recoil = Math.max(0, tower.recoil - dt * 4.5);
      tower.flash = Math.max(0, tower.flash - dt * 6);
      tower.resonanceLock = Math.max(0, tower.resonanceLock - dt);
      const stats = tower.stats;
      if (stats.shardInterval > 0) {
        tower.shardCooldown -= dt;
      }
      const target = this.acquire(tower);
      tower.targetId = target ? target.id : null;
      if (!target) continue;
      const pos = this.towerPosition(tower);
      const angle = Math.atan2(target.pos.y - pos.y, target.pos.x - pos.x);
      tower.aimAngle = angleLerp(tower.aimAngle, angle, 1 - Math.exp(-dt * 12));

      if (stats.shardInterval > 0 && tower.shardCooldown <= 0) {
        this.fireShard(tower, target);
        tower.shardCooldown = stats.shardInterval;
      }
      if (tower.cooldown <= 0) {
        this.fire(tower, target);
        tower.cooldown = 1 / Math.max(0.05, stats.fireRate);
      }
    }
  }

  private acquire(tower: Tower): Enemy | null {
    const pos = this.towerPosition(tower);
    const range = tower.stats.range;
    let best: Enemy | null = null;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (Math.hypot(e.pos.x - pos.x, e.pos.y - pos.y) > range) continue;
      if (!best) {
        best = e;
        continue;
      }
      switch (tower.targetMode) {
        case 'first':
          if (e.dist > best.dist) best = e;
          break;
        case 'last':
          if (e.dist < best.dist) best = e;
          break;
        case 'strongest':
          if (e.hp > best.hp) best = e;
          break;
        case 'weakest':
          if (e.hp < best.hp) best = e;
          break;
        case 'closest':
          if (dist(e.pos, pos) < dist(best.pos, pos)) best = e;
          break;
      }
    }
    return best;
  }

  private fire(tower: Tower, target: Enemy): void {
    const def = TOWERS[tower.type];
    const stats = tower.stats;
    const pos = this.towerPosition(tower);
    tower.recoil = 1;
    tower.flash = 1;
    const muzZ = tower.type === 'ranger' ? 1.7 : tower.type === 'bombard' ? 1.85 : tower.type === 'frostwell' ? 2.0 : 1.9;
    const start = { x: pos.x, y: pos.y };

    if (def.attackKind === 'arrow') {
      const shots = Math.max(1, Math.round(stats.shots));
      for (let i = 0; i < shots; i++) {
        this.spawnProjectile('arrow', start, target, stats.damage, {
          aoe: 0,
          armorPierce: stats.armorPierce,
          mark: stats.mark,
          markDuration: stats.markDuration,
          speed: stats.projSpeed,
          towerUid: tower.uid,
          z: muzZ,
          spread: shots > 1 ? (i - (shots - 1) / 2) * 0.09 : 0,
        });
      }
      this.audioQueue.push('arrow');
      this.fx.push({ kind: 'impact', x: start.x, y: start.y, z: muzZ, attack: 'arrow', radius: 0.2 });
    } else if (def.attackKind === 'cannon') {
      this.spawnProjectile('shell', start, target, stats.damage, {
        aoe: stats.aoe,
        armorPierce: stats.armorPierce,
        cluster: stats.cluster,
        clusterDamage: stats.clusterDamage,
        speed: stats.projSpeed,
        towerUid: tower.uid,
        z: muzZ,
        arc: 1.4 + stats.range * 0.18,
      });
      this.audioQueue.push('cannon');
      this.fx.push({ kind: 'impact', x: start.x, y: start.y, z: muzZ, attack: 'cannon', radius: 0.35 });
    } else if (def.attackKind === 'ice') {
      this.spawnProjectile('ice', start, target, stats.damage, {
        aoe: 0.95,
        slowFactor: stats.slowFactor,
        slowDuration: stats.slowDuration,
        splashSlow: 0.95,
        speed: stats.projSpeed,
        towerUid: tower.uid,
        z: muzZ,
      });
      this.audioQueue.push('ice');
    } else {
      this.fireLightning(tower, target);
    }
  }

  private fireLightning(tower: Tower, target: Enemy): void {
    const stats = tower.stats;
    const pos = this.towerPosition(tower);
    const targets: Enemy[] = [target];
    const hit = new Set<number>([target.id]);
    let last = target;
    const chainRange = stats.chainRange * (this.isChilled(target) ? 1 + RESONANCE.chillChainBonus : 1);
    if (this.isChilled(target)) {
      this.resonanceProc(tower, target, 'RESONANCE', '#a9e9ff');
    }
    for (let i = 0; i < stats.chain; i++) {
      let best: Enemy | null = null;
      let bestDist = chainRange;
      for (const e of this.enemies) {
        if (e.dead || hit.has(e.id)) continue;
        const d = dist(e.pos, last.pos);
        if (d <= bestDist) {
          best = e;
          bestDist = d;
        }
      }
      if (!best) break;
      targets.push(best);
      hit.add(best.id);
      last = best;
    }
    const pts = [{ x: pos.x, y: pos.y, z: 2.0 }];
    targets.forEach((e, i) => {
      pts.push({ x: e.pos.x, y: e.pos.y, z: e.type === 'boss' ? 1.5 : 0.55 });
      const dmg = stats.damage * Math.pow(stats.chainFalloff, i);
      this.damage(e, dmg, 'lightning', { armorPierce: stats.armorPierce, tower });
    });
    this.beams.push({ pts, ttl: 0.22, maxTtl: 0.22, kind: 'lightning', seed: Math.floor(this.rand() * 100000) });
    this.audioQueue.push('lightning');
    this.fx.push({ kind: 'impact', x: target.pos.x, y: target.pos.y, z: 0.6, attack: 'lightning', radius: 0.5 });
    tower.recoil = 1;
    tower.flash = 1;
  }

  private fireShard(tower: Tower, target: Enemy): void {
    const stats = tower.stats;
    const pos = this.towerPosition(tower);
    this.spawnProjectile('shard', { x: pos.x, y: pos.y }, target, stats.shardDamage, {
      aoe: stats.shardSplash,
      speed: 14,
      towerUid: tower.uid,
      z: 2.3,
      spin: 1,
    });
    tower.recoil = 0.6;
    this.audioQueue.push('shard');
  }

  private spawnProjectile(
    kind: ProjectileKind,
    start: Vec,
    target: Enemy,
    damage: number,
    opts: {
      aoe?: number;
      armorPierce?: number;
      slowFactor?: number;
      slowDuration?: number;
      splashSlow?: number;
      cluster?: number;
      clusterDamage?: number;
      mark?: number;
      markDuration?: number;
      speed?: number;
      towerUid?: number;
      z?: number;
      arc?: number;
      spread?: number;
      spin?: number;
    },
  ): void {
    const tx = target.pos.x;
    const ty = target.pos.y;
    const d = Math.max(0.25, dist(start, { x: tx, y: ty }));
    const speed = opts.speed ?? 14;
    const sz = opts.z ?? 0.8;
    const spread = opts.spread ?? 0;
    const sx = start.x + Math.cos(towerOffsetAngle(target, start) + spread) * 0.15;
    const sy = start.y + Math.sin(towerOffsetAngle(target, start) + spread) * 0.15;
    this.projectiles.push({
      id: this.nextProjectileId++,
      kind,
      sx,
      sy,
      x: sx,
      y: sy,
      z: sz,
      tx,
      ty,
      targetId: target.id,
      t: 0,
      duration: Math.max(0.1, d / speed),
      arc: opts.arc ?? 0,
      angle: Math.atan2(ty - start.y, tx - start.x),
      spin: opts.spin ?? 0,
      damage,
      aoe: opts.aoe ?? 0,
      armorPierce: opts.armorPierce ?? 0,
      slowFactor: opts.slowFactor ?? 0,
      slowDuration: opts.slowDuration ?? 0,
      splashSlow: opts.splashSlow ?? 0,
      cluster: opts.cluster ?? 0,
      clusterDamage: opts.clusterDamage ?? 0,
      mark: opts.mark ?? 0,
      markDuration: opts.markDuration ?? 0,
      towerUid: opts.towerUid ?? 0,
      dead: false,
    });
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.dead) continue;
      const target = p.targetId != null ? this.enemies.find((e) => e.id === p.targetId && !e.dead) : undefined;
      if (target) {
        p.tx = target.pos.x;
        p.ty = target.pos.y;
      } else if (p.kind === 'arrow' || p.kind === 'ice' || p.kind === 'shard') {
        p.dead = true;
        continue;
      }
      const prevX = p.x;
      const prevY = p.y;
      p.t += dt / p.duration;
      const t = Math.min(1, p.t);
      p.x = p.sx + (p.tx - p.sx) * t;
      p.y = p.sy + (p.ty - p.sy) * t;
      p.angle = Math.atan2(p.y - prevY, p.x - prevX);
      p.z = p.kind === 'shell'
        ? 0.35 + Math.sin(Math.PI * t) * p.arc
        : p.kind === 'ice'
          ? 0.7 + Math.sin(Math.PI * t) * 0.25
          : p.kind === 'shard'
            ? 1.5 + Math.sin(Math.PI * t) * 0.5
            : 0.55 + Math.sin(t * Math.PI) * 0.35;
      if (p.t >= 1) {
        this.impact(p, target);
        p.dead = true;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  private impact(p: Projectile, target: Enemy | undefined): void {
    if (p.kind === 'arrow') {
      if (!target) return;
      this.damage(target, p.damage, 'arrow', { armorPierce: p.armorPierce });
      if (!target.dead && p.mark > 0) {
        target.markUntil = Math.max(target.markUntil, this.time + p.markDuration);
        target.markBonus = Math.max(target.markBonus, p.mark);
        this.fx.push({ kind: 'mark', x: target.pos.x, y: target.pos.y });
      }
      this.fx.push({ kind: 'impact', x: p.tx, y: p.ty, z: 0.55, attack: 'arrow', radius: 0.3 });
      return;
    }
    if (p.kind === 'shell') {
      const source = this.towers.find((t) => t.uid === p.towerUid);
      this.explode(p.tx, p.ty, p.aoe, p.damage, p.armorPierce, p.cluster, p.clusterDamage, source);
      this.blasts.push({
        x: p.tx,
        y: p.ty,
        radius: Math.max(0.6, p.aoe),
        ttl: 0.5,
        maxTtl: 0.5,
        kind: 'cannon',
        seed: Math.floor(this.rand() * 100000),
      });
      this.fx.push({ kind: 'impact', x: p.tx, y: p.ty, z: 0.2, attack: 'cannon', radius: p.aoe });
      this.audioQueue.push('explosion');
      this.shake = Math.max(this.shake, 0.18);
      return;
    }
    if (p.kind === 'ice') {
      if (target) this.damage(target, p.damage, 'ice', { armorPierce: p.armorPierce });
      const splash = p.splashSlow;
      if (splash > 0) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.pos.x - p.tx, e.pos.y - p.ty) <= splash) {
            this.applyChill(e, p.slowFactor, p.slowDuration);
          }
        }
      }
      this.blasts.push({
        x: p.tx,
        y: p.ty,
        radius: Math.max(0.6, splash),
        ttl: 0.45,
        maxTtl: 0.45,
        kind: 'ice',
        seed: Math.floor(this.rand() * 100000),
      });
      this.fx.push({ kind: 'impact', x: p.tx, y: p.ty, z: 0.3, attack: 'ice', radius: p.aoe });
      this.audioQueue.push('iceHit');
      return;
    }
    // shard
    if (p.aoe > 0) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.pos.x - p.tx, e.pos.y - p.ty) <= p.aoe) {
          const falloff = 1 - 0.25 * (Math.hypot(e.pos.x - p.tx, e.pos.y - p.ty) / p.aoe);
          this.damage(e, p.damage * falloff, 'ice', { armorPierce: p.armorPierce });
        }
      }
    } else if (target) {
      this.damage(target, p.damage, 'ice', { armorPierce: p.armorPierce });
    }
    this.blasts.push({
      x: p.tx,
      y: p.ty,
      radius: Math.max(0.5, p.aoe),
      ttl: 0.4,
      maxTtl: 0.4,
      kind: 'cluster',
      seed: Math.floor(this.rand() * 100000),
    });
    this.fx.push({ kind: 'impact', x: p.tx, y: p.ty, z: 0.3, attack: 'ice', radius: p.aoe });
    this.audioQueue.push('iceHit');
  }

  private explode(
    x: number,
    y: number,
    radius: number,
    damage: number,
    armorPierce: number,
    cluster: number,
    clusterDamage: number,
    source?: Tower,
  ): void {
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - x, e.pos.y - y);
      if (d <= radius + e.radius * 0.4) {
        const falloff = 1 - 0.3 * Math.min(1, d / radius);
        this.damage(e, damage * falloff, 'cannon', { armorPierce, tower: source });
      }
    }
    if (cluster > 0) {
      for (let i = 0; i < cluster; i++) {
        const angle = (i / cluster) * Math.PI * 2 + this.rand() * 0.7;
        const r = radius * (0.55 + this.rand() * 0.45);
        const cx = x + Math.cos(angle) * r;
        const cy = y + Math.sin(angle) * r;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.pos.x - cx, e.pos.y - cy) <= 0.62 + e.radius * 0.3) {
            this.damage(e, clusterDamage, 'cannon', { armorPierce, tower: source });
          }
        }
        this.blasts.push({
          x: cx,
          y: cy,
          radius: 0.75,
          ttl: 0.38,
          maxTtl: 0.38,
          kind: 'cluster',
          seed: Math.floor(this.rand() * 100000),
        });
        this.fx.push({ kind: 'impact', x: cx, y: cy, z: 0.15, attack: 'cannon', radius: 0.7 });
      }
    }
  }

  private applyChill(e: Enemy, factor: number, duration: number): void {
    if (factor <= 0) return;
    const until = this.time + duration;
    if (factor >= e.slowFactor - 0.001) {
      e.slowFactor = Math.max(e.slowFactor, factor);
      e.slowUntil = Math.max(e.slowUntil, until);
    } else if (until > e.slowUntil) {
      e.slowUntil = until;
    }
  }

  private isChilled(e: Enemy): boolean {
    return this.time < e.slowUntil;
  }

  private resonanceProc(tower: Tower, e: Enemy, label: string, color: string): void {
    this.stats.resonance += 1;
    e.resonanceFlash = 0.5;
    if (this.time - this.lastResonanceFx > 0.55) {
      this.lastResonanceFx = this.time;
      this.floaters.push({
        x: e.pos.x,
        y: e.pos.y,
        z: 1.6,
        text: label,
        color,
        ttl: 0.9,
        maxTtl: 0.9,
        size: 11,
      });
      this.fx.push({ kind: 'resonance', x: e.pos.x, y: e.pos.y });
    }
  }

  private auraFactor(e: Enemy): number {
    let reduction = 0;
    for (const other of this.enemies) {
      if (other.dead || other.id === e.id || other.type !== 'shieldbearer') continue;
      const def = ENEMIES.shieldbearer;
      if (Math.hypot(other.pos.x - e.pos.x, other.pos.y - e.pos.y) <= (def.auraRadius ?? 2)) {
        reduction = Math.max(reduction, def.auraReduction ?? 0.25);
        other.auraFlash = Math.max(other.auraFlash, 0.3);
      }
    }
    return reduction;
  }

  private damage(e: Enemy, raw: number, kind: AttackKind, opts: { armorPierce?: number; tower?: Tower } = {}): void {
    if (e.dead || raw <= 0) return;
    let dmg = raw;
    const marked = this.time < e.markUntil;
    if (marked) dmg *= 1 + e.markBonus;
    if (kind === 'cannon') {
      if (marked) {
        dmg *= 1 + RESONANCE.markRangerBonus;
        if (opts.tower) this.resonanceProc(opts.tower, e, 'MARK SYNERGY', '#ffd166');
      }
      if (this.isChilled(e)) {
        dmg *= 1 + RESONANCE.chillBombardBonus;
        if (opts.tower) this.resonanceProc(opts.tower, e, 'SHATTER', '#a9e9ff');
      }
    }
    if (this.isChilled(e) && this.boon.chillVuln > 0) {
      dmg *= 1 + this.boon.chillVuln;
    }
    const aura = this.auraFactor(e);
    if (aura > 0) dmg *= 1 - aura;
    const armor = Math.max(0, e.armor * (1 - (opts.armorPierce ?? 0)));
    dmg = Math.max(dmg * 0.18, dmg - armor);
    if (dmg <= 0) return;

    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, dmg);
      e.shield -= absorbed;
      dmg -= absorbed;
      e.shieldFlash = 0.35;
      this.stats.damage += absorbed;
      if (e.shield <= 0) {
        e.shield = 0;
        e.shieldDelay = ENEMIES.boss.shieldDelay ?? 4.5;
        this.fx.push({ kind: 'shieldBreak', x: e.pos.x, y: e.pos.y });
        this.blasts.push({ x: e.pos.x, y: e.pos.y, radius: 1.6, ttl: 0.7, maxTtl: 0.7, kind: 'shield', seed: 3 });
        this.floaters.push({
          x: e.pos.x,
          y: e.pos.y,
          z: 2.2,
          text: 'SHIELD BROKEN',
          color: '#9fdcff',
          ttl: 1.6,
          maxTtl: 1.6,
          size: 15,
        });
        this.audioQueue.push('shieldBreak');
        this.notify('Guardian shield broken — hit it now!', 'good');
      }
      if (dmg <= 0) {
        e.hpShowUntil = this.time + 2;
        return;
      }
    }

    e.hp -= dmg;
    e.hitFlash = 1;
    e.hpShowUntil = this.time + 2.4;
    this.stats.damage += dmg;
    if (dmg >= 12 || kind === 'cannon') {
      this.floaters.push({
        x: e.pos.x,
        y: e.pos.y,
        z: 1.2,
        text: `${Math.round(dmg)}`,
        color: kind === 'cannon' ? '#ffc46b' : kind === 'lightning' ? '#d9b7ff' : kind === 'ice' ? '#b7ecff' : '#ffffff',
        ttl: 0.8,
        maxTtl: 0.8,
        size: dmg >= 60 ? 16 : 12,
      });
    }
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Enemy): void {
    if (e.dead) return;
    e.dead = true;
    e.reward = Math.round(e.reward * this.boon.credits);
    this.addCredits(e.reward);
    this.stats.kills += 1;
    this.addFury(e);
    this.addPulseCharge(e.pulse * (this.options.pulseRate ?? 1) * this.boon.pulse);
    this.fx.push({ kind: 'death', x: e.pos.x, y: e.pos.y, enemy: e.type });
    this.audioQueue.push(e.type === 'boss' ? 'bossDeath' : 'death');
    if (e.type === 'boss') {
      this.shake = Math.max(this.shake, 0.9);
      this.floaters.push({
        x: e.pos.x,
        y: e.pos.y,
        z: 2,
        text: `+${e.reward}`,
        color: '#ffd166',
        ttl: 1.8,
        maxTtl: 1.8,
        size: 20,
      });
      this.notify('The Rift Guardian falls. Hold the line!', 'good');
      this.blasts.push({ x: e.pos.x, y: e.pos.y, radius: 3, ttl: 1.4, maxTtl: 1.4, kind: 'shield', seed: 9 });
    } else if (e.reward >= 25) {
      this.floaters.push({ x: e.pos.x, y: e.pos.y, z: 1.1, text: `+${e.reward}`, color: '#ffd166', ttl: 0.9, maxTtl: 0.9, size: 12 });
    }
    if (this.isChilled(e)) {
      this.blasts.push({ x: e.pos.x, y: e.pos.y, radius: 0.5, ttl: 0.4, maxTtl: 0.4, kind: 'ice', seed: 2 });
    }
  }

  private updateFields(dt: number): void {
    for (const f of this.fields) f.ttl -= dt;
    this.fields = this.fields.filter((f) => f.ttl > 0);
  }

  private checkWaveComplete(): void {
    if (this.settling) return;
    const alive = this.enemies.some((e) => !e.dead);
    const spawnedAll = this.spawnIndex >= this.spawnQueue.length;
    if (alive || !spawnedAll) return;
    // Linger for a short twilight so every day visibly ends in starlight.
    this.settling = true;
    this.caches = [];
  }

  private finishDay(): void {
    this.settling = false;
    const cleared = this.wave;
    this.wavesCleared = cleared;
    const boss = this.map.waves[cleared - 1]?.boss;
    const bonus = Math.round((GAME.waveClearBonusBase + cleared * GAME.waveClearBonusPerWave) * (this.options.waveBonus ?? 1) * this.boon.dayBonus);
    const interest = this.boon.interest > 0 ? Math.min(140, Math.round(this.credits * this.boon.interest)) : 0;
    this.addCredits(bonus + interest);
    if (cleared >= GAME.maxWaves) {
      this.win();
      return;
    }
    this.phase = 'prep';
    this.prepRemaining = GAME.preWaveTime;
    this.prepDawn = 0;
    this.light = 0.3;
    this.pulse.armed = false;
    this.projectiles = [];
    this.beams = [];
    this.caches = [];
    this.breakFury();
    this.boonChoices = this.rollBoons(3);
    this.notify(`Day ${cleared} cleared  +${bonus} credits${interest > 0 ? `  +${interest} interest` : ''}`, 'good');
    this.announce(`Day ${cleared} cleared`, boss ? 'The Guardian is beaten. The rift closes.' : 'Night lifts. A new dawn, and a new boon.', false);
    this.audioQueue.push('waveClear');
  }

  private win(): void {
    if (this.phase === 'won') return;
    this.phase = 'won';
    this.pulse.armed = false;
    this.result = this.buildResult();
    this.audioQueue.push('win');
  }

  private lose(): void {
    if (this.phase === 'lost') return;
    this.phase = 'lost';
    this.pulse.armed = false;
    this.enemies.forEach((e) => (e.dead = true));
    this.result = this.buildResult();
    this.audioQueue.push('lose');
  }

  private buildResult(): MatchResult {
    const victory = this.phase === 'won';
    const stars = victory ? (this.coreHp >= GAME.starThresholds[1] ? 3 : this.coreHp >= GAME.starThresholds[0] ? 2 : 1) : 0;
    const shards = victory ? 15 + stars * 10 + (this.map.difficulty - 1) * 5 : 0;
    return {
      mapId: this.map.id,
      mapName: this.map.name,
      victory,
      waves: victory ? GAME.maxWaves : this.wavesCleared,
      kills: this.stats.kills,
      creditsEarned: this.stats.creditsEarned,
      shards,
      stars,
      coreHp: this.coreHp,
      coreMax: this.coreMax,
      duration: this.time,
      towers: this.stats.towers,
      resonance: this.stats.resonance,
      difficulty: this.map.difficulty,
      furyBest: this.furyBest,
      caches: this.stats.caches,
      boons: this.boons.slice(),
    };
  }

  /** Captures the live battle (never finished runs) for local resume. */
  exportRun(): GameRunState | null {
    if (this.phase === 'won' || this.phase === 'lost') return null;
    return {
      v: 1,
      phase: this.phase,
      time: this.time,
      wave: this.wave,
      wavesCleared: this.wavesCleared,
      credits: this.credits,
      coreHp: this.coreHp,
      coreMax: this.coreMax,
      speed: this.speed,
      autoStart: this.autoStart,
      light: this.light,
      prepRemaining: this.prepRemaining,
      prepDawn: this.prepDawn,
      duskBonus: this.duskBonus,
      lightCue: this.lightCue,
      settling: this.settling,
      waveElapsed: this.waveElapsed,
      spawnIndex: this.spawnIndex,
      cacheTimer: this.cacheTimer,
      pulseCharge: this.pulse.charge,
      pulseAnnounced: this.pulseAnnounced,
      boons: this.boons.slice(),
      boonChoices: this.boonChoices.map((b) => b.id),
      caches: this.caches.map((c) => ({ ...c })),
      fury: this.fury,
      furyTimer: this.furyTimer,
      furyNext: this.furyNext,
      furyBest: this.furyBest,
      stats: { ...this.stats },
      enemies: this.enemies.filter((e) => !e.dead).map((e) => ({ ...e, pos: { ...e.pos } })),
      towers: this.towers.map((t) => ({
        uid: t.uid,
        type: t.type,
        pad: t.pad,
        branch: t.branch,
        tier: t.tier,
        invested: t.invested,
        cooldown: t.cooldown,
        shardCooldown: t.shardCooldown,
        targetMode: t.targetMode,
        aimAngle: t.aimAngle,
        idle: t.idle,
      })),
      fields: this.fields.map((f) => ({ ...f })),
      nextEnemyId: this.nextEnemyId,
      nextTowerId: this.nextTowerId,
      nextProjectileId: this.nextProjectileId,
      nextNoticeId: this.noticeId,
      nextCacheId: this.nextCacheId,
      lastResonanceFx: this.lastResonanceFx,
    };
  }

  /** Rebuilds a live battle from exportRun(). Returns null for invalid data. */
  static restore(map: MapDef, options: MatchOptions, raw: unknown): Game | null {
    if (!raw || typeof raw !== 'object') return null;
    const s = raw as Partial<GameRunState>;
    if (s.v !== 1 || (s.phase !== 'prep' && s.phase !== 'wave')) return null;
    const num = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
    const int = (value: unknown, fallback: number, min: number, max: number): number => Math.round(clamp(num(value, fallback), min, max));
    const coreMax = int(s.coreMax, GAME.coreHealth, 1, 999);
    const coreHp = int(s.coreHp, coreMax, 0, coreMax);
    if (coreHp <= 0) return null;
    const wave = Math.round(num(s.wave, 0));
    if (!Number.isInteger(wave) || wave < 0 || wave > GAME.maxWaves) return null;
    if (s.phase === 'wave' && (wave < 1 || wave > GAME.maxWaves)) return null;
    if (s.phase === 'prep' && wave > GAME.maxWaves - 1) return null;

    const g = new Game(map, options);
    g.phase = s.phase;
    g.paused = false;
    g.wave = wave;
    g.wavesCleared = int(s.wavesCleared, 0, 0, GAME.maxWaves);
    g.credits = Math.max(0, Math.round(num(s.credits, g.credits)));
    g.coreMax = coreMax;
    g.coreHp = coreHp;
    g.time = Math.max(0, num(s.time, 0));
    const maxSpeed = options.maxSpeed ?? 2;
    g.speed = s.speed === 3 && maxSpeed >= 3 ? 3 : s.speed === 2 ? 2 : 1;
    g.autoStart = s.autoStart === true;
    g.light = clamp(num(s.light, 1), 0.02, 1);
    g.prepRemaining = clamp(num(s.prepRemaining, 0), 0, GAME.preWaveTime);
    g.prepDawn = clamp(num(s.prepDawn, 1), 0, 1);
    g.duskBonus = clamp(num(s.duskBonus, 0), 0, 60);
    g.lightCue = int(s.lightCue, 0, 0, 2);
    g.settling = s.phase === 'wave' && s.settling === true;
    g.waveElapsed = Math.max(0, num(s.waveElapsed, 0));
    g.cacheTimer = clamp(num(s.cacheTimer, 10), 0, 60);
    g.pulse.charge = clamp(num(s.pulseCharge, 0), 0, GAME.pulseMax);
    g.pulse.max = GAME.pulseMax;
    g.pulse.armed = false;
    g.pulseAnnounced = s.pulseAnnounced === true || g.pulse.charge >= GAME.pulseMax;
    g.boons = Array.isArray(s.boons)
      ? [...new Set(s.boons.filter((id): id is string => typeof id === 'string' && !!BOONS_BY_ID[id]))]
      : [];
    g.boonChoices =
      g.phase === 'prep' && Array.isArray(s.boonChoices)
        ? s.boonChoices
            .map((id) => (typeof id === 'string' ? BOONS_BY_ID[id] : undefined))
            .filter((b): b is BoonDef => !!b && !g.boons.includes(b.id))
            .slice(0, 3)
        : [];
    g.fury = Math.max(0, Math.round(num(s.fury, 0)));
    g.furyTimer = clamp(num(s.furyTimer, 0), 0, GAME.furyWindow);
    g.furyNext = Math.max(GAME.furyStep, Math.round(num(s.furyNext, GAME.furyStep)));
    if (g.furyNext <= g.fury) g.furyNext = (Math.floor(g.fury / GAME.furyStep) + 1) * GAME.furyStep;
    g.furyBest = Math.max(g.fury, Math.round(num(s.furyBest, 0)));

    const st = s.stats ?? ({} as Partial<GameRunState['stats']>);
    g.stats = {
      kills: int(st.kills, 0, 0, 1e9),
      leaks: int(st.leaks, 0, 0, 1e9),
      resonance: int(st.resonance, 0, 0, 1e9),
      creditsEarned: int(st.creditsEarned, 0, 0, 1e12),
      towers: 0,
      damage: Math.max(0, num(st.damage, 0)),
      pulseUses: int(st.pulseUses, 0, 0, 1e9),
      caches: int(st.caches, 0, 0, 1e9),
    };

    // Towers rebuild from type, branch and tier; stats are recalculated with boons below.
    const usedPads = new Set<number>();
    const usedUids = new Set<number>();
    let maxUid = 0;
    for (const rawTower of Array.isArray(s.towers) ? s.towers : []) {
      if (!rawTower || typeof rawTower !== 'object') continue;
      const t = rawTower as Partial<GameRunState['towers'][number]>;
      if (typeof t.type !== 'string' || !(t.type in TOWERS)) continue;
      const pad = Math.round(num(t.pad, -1));
      if (!Number.isInteger(pad) || pad < 0 || pad >= g.pads.length || usedPads.has(pad)) continue;
      const branch: BranchId | null = t.branch === 'A' || t.branch === 'B' ? t.branch : null;
      const tier = int(t.tier, 0, 0, MAX_TIER);
      if (tier > 0 && !branch) continue;
      let uid = Math.round(num(t.uid, 0));
      if (uid <= 0 || usedUids.has(uid)) uid = Math.max(maxUid, Math.round(num(s.nextTowerId, 1)), 1) + 1;
      usedPads.add(pad);
      usedUids.add(uid);
      maxUid = Math.max(maxUid, uid);
      const def = TOWERS[t.type as TowerId];
      const mode = TARGET_MODES.some((m) => m.id === t.targetMode) ? (t.targetMode as TargetMode) : 'first';
      const tower: Tower = {
        uid,
        type: t.type as TowerId,
        pad,
        branch,
        tier,
        stats: towerStats(def, branch, tier),
        invested: Math.max(def.cost, Math.round(num(t.invested, def.cost))),
        cooldown: clamp(num(t.cooldown, 0), 0, 30),
        shardCooldown: clamp(num(t.shardCooldown, 0), 0, 30),
        targetMode: mode,
        targetId: null,
        aimAngle: num(t.aimAngle, 0),
        recoil: 0,
        flash: 0,
        idle: num(t.idle, 0),
        resonanceLock: 0,
      };
      g.pads[pad].tower = tower;
      g.towers.push(tower);
    }
    g.stats.towers = usedUids.size;
    g.nextTowerId = Math.max(1, Math.round(num(s.nextTowerId, 1)), maxUid + 1);

    // Enemies: copy every live field, defaulting anything missing.
    let maxEnemyId = 0;
    for (const rawEnemy of Array.isArray(s.enemies) ? s.enemies : []) {
      if (!rawEnemy || typeof rawEnemy !== 'object') continue;
      const e = rawEnemy as Partial<Enemy>;
      if (typeof e.type !== 'string' || !(e.type in ENEMIES) || e.dead === true) continue;
      const def = ENEMIES[e.type as EnemyId];
      const maxHp = Math.max(1, Math.round(num(e.maxHp, def.hp)));
      const hp = clamp(num(e.hp, maxHp), 0, maxHp);
      if (hp <= 0) continue;
      const id = Math.round(num(e.id, 0));
      const shieldMax = Math.max(0, num(e.shieldMax, def.shield ?? 0));
      const enemy: Enemy = {
        id: id > 0 && id <= 1e9 ? id : maxEnemyId + 1,
        type: e.type as EnemyId,
        hp,
        maxHp,
        armor: Math.max(0, num(e.armor, 0)),
        speed: Math.max(0.05, num(e.speed, def.speed)),
        reward: Math.max(0, Math.round(num(e.reward, def.reward))),
        coreDamage: Math.max(0, Math.round(num(e.coreDamage, def.coreDamage))),
        pulse: Math.max(0, num(e.pulse, def.pulse)),
        dist: Math.max(0, num(e.dist, 0)),
        lane: clamp(num(e.lane, 0), -0.6, 0.6),
        pos: { x: num(e.pos?.x, 0), y: num(e.pos?.y, 0) },
        radius: def.radius,
        dead: false,
        slowFactor: clamp(num(e.slowFactor, 0), 0, 0.95),
        slowUntil: Math.max(0, num(e.slowUntil, 0)),
        markBonus: Math.max(0, num(e.markBonus, 0)),
        markUntil: Math.max(0, num(e.markUntil, 0)),
        shield: clamp(num(e.shield, 0), 0, shieldMax),
        shieldMax,
        shieldDelay: clamp(num(e.shieldDelay, 0), 0, 30),
        shieldRegen: Math.max(0, num(e.shieldRegen, def.shieldRegen ?? 0)),
        shieldFlash: Math.max(0, num(e.shieldFlash, 0)),
        hpShowUntil: Math.max(0, num(e.hpShowUntil, 0)),
        hitFlash: Math.max(0, num(e.hitFlash, 0)),
        auraFlash: Math.max(0, num(e.auraFlash, 0)),
        resonanceFlash: Math.max(0, num(e.resonanceFlash, 0)),
        phase: int(e.phase, 1, 1, 3),
        summonTimer: clamp(num(e.summonTimer, 10), 0, 60),
        anim: num(e.anim, 0),
      };
      maxEnemyId = Math.max(maxEnemyId, enemy.id);
      g.enemies.push(enemy);
    }
    g.nextEnemyId = Math.max(1, Math.round(num(s.nextEnemyId, 1)), maxEnemyId + 1);

    g.fields = (Array.isArray(s.fields) ? s.fields : [])
      .filter((f): f is PulseField => !!f && typeof f === 'object' && Number.isFinite(f.x) && Number.isFinite(f.y))
      .map((f) => ({
        x: f.x,
        y: f.y,
        radius: clamp(num(f.radius, GAME.pulseRadius), 0.5, 12),
        ttl: clamp(num(f.ttl, 1), 0, 60),
        maxTtl: clamp(num(f.maxTtl, GAME.pulseDuration), 0.1, 60),
        seed: Math.round(num(f.seed, 1)),
      }))
      .filter((f) => f.ttl > 0);

    let maxCacheId = 0;
    const caches: Cache[] = [];
    for (const rawCache of Array.isArray(s.caches) ? s.caches : []) {
      if (!rawCache || typeof rawCache !== 'object') continue;
      const c = rawCache as Partial<Cache>;
      if (c.kind !== 'credits' && c.kind !== 'pulse' && c.kind !== 'core') continue;
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
      const ttl = clamp(num(c.ttl, 1), 0, 60);
      if (ttl <= 0) continue;
      const id = Math.max(1, Math.round(num(c.id, maxCacheId + 1)));
      maxCacheId = Math.max(maxCacheId, id);
      caches.push({
        id,
        x: c.x as number,
        y: c.y as number,
        kind: c.kind,
        ttl,
        maxTtl: clamp(num(c.maxTtl, GAME.cacheTtl), ttl, 60),
      });
    }
    g.caches = caches;
    g.nextCacheId = Math.max(1, Math.round(num(s.nextCacheId, 1)), maxCacheId + 1);
    g.nextProjectileId = Math.max(1, Math.round(num(s.nextProjectileId, 1)));
    g.noticeId = Math.max(0, Math.round(num(s.nextNoticeId, 0)));
    g.lastResonanceFx = num(s.lastResonanceFx, -10);

    if (g.phase === 'wave') {
      const def = map.waves[g.wave - 1];
      g.spawnQueue = def ? buildSpawnQueue(def) : [];
      g.spawnIndex = int(s.spawnIndex, 0, 0, g.spawnQueue.length);
    } else {
      g.spawnQueue = [];
      g.spawnIndex = 0;
      g.waveElapsed = 0;
      g.settling = false;
    }

    // Boons refresh every tower's stats and set the night / economy modifiers.
    g.recomputeBoons();
    g.selectedUid = null;
    g.buildType = null;
    g.hoverPad = -1;
    g.notices = [];
    g.announcement = null;
    g.projectiles = [];
    g.blasts = [];
    g.beams = [];
    g.floaters = [];
    g.fx = [];
    g.audioQueue = [];
    g.result = null;
    g.notify(g.phase === 'prep' ? 'Battle resumed — make ready at dawn.' : 'Battle resumed — hold the line.', 'info');
    return g;
  }

  drainAudio(): SfxName[] {
    if (this.audioQueue.length === 0) return [];
    const out = this.audioQueue;
    this.audioQueue = [];
    return out;
  }

  // ---------------------------------------------------------------- snapshot

  snapshot(): GameSnapshot {
    const selectedTower = this.towers.find((t) => t.uid === this.selectedUid) ?? null;
    let selected: SelectedTowerView | null = null;
    if (selectedTower) {
      const def = TOWERS[selectedTower.type];
      const branch = selectedTower.branch ? def.branches.find((b) => b.id === selectedTower.branch) : null;
      const upgrades: SelectedTowerView['upgrades'] = [];
      if (selectedTower.tier < MAX_TIER) {
        const list = branch ? [branch] : def.branches;
        const cur = selectedTower.stats;
        const curDps = Math.round(cur.damage * cur.fireRate * cur.shots);
        for (const b of list) {
          const next = b.tiers[selectedTower.tier];
          if (!next) continue;
          const base = towerStats(def, b.id, selectedTower.tier + 1);
          const nextDamage = base.damage * this.boon.damage;
          const nextRate = base.fireRate * this.boon.rate;
          upgrades.push({
            branch: b.id,
            branchName: b.name,
            title: next.name,
            cost: next.cost,
            description: next.description,
            canAfford: this.credits >= next.cost,
            dps: curDps,
            nextDps: Math.round(nextDamage * nextRate * base.shots),
          });
        }
      }
      selected = {
        uid: selectedTower.uid,
        type: selectedTower.type,
        name: def.name,
        level: 1 + selectedTower.tier,
        branch: selectedTower.branch,
        branchName: branch?.name ?? null,
        tier: selectedTower.tier,
        targetMode: selectedTower.targetMode,
        invested: selectedTower.invested,
        sellValue: Math.floor(selectedTower.invested * this.sellRate),
        stats: selectedTower.stats,
        maxed: selectedTower.tier >= MAX_TIER,
        upgrades,
      };
    }
    const waveDef = this.nextWaveDef;
    const activeDef = this.phase === 'wave' ? this.map.waves[this.wave - 1] ?? null : null;
    const wave2Def = this.options.waveIntel ? this.map.waves[this.wave + 1] ?? null : null;
    const previewOf = (def: WaveDef): WavePreview => ({
      index: def.index,
      name: def.name,
      boss: def.boss,
      groups: this.previewGroups(def),
    });
    const bossEnemy = this.enemies.find((e) => e.type === 'boss' && !e.dead) ?? null;
    return {
      phase: this.phase,
      paused: this.paused,
      speed: this.speed,
      autoStart: this.autoStart,
      wave: this.wave,
      maxWaves: GAME.maxWaves,
      wavesCleared: this.wavesCleared,
      credits: this.credits,
      coreHp: this.coreHp,
      coreMax: this.coreMax,
      waveActive: this.phase === 'wave',
      prepRemaining: this.prepRemaining,
      earlyBonus: this.earlyBonus,
      nextWave: waveDef ? previewOf(waveDef) : null,
      activeWave: activeDef ? previewOf(activeDef) : null,
      buildType: this.buildType,
      selected,
      pulse: {
        charge: this.pulse.charge,
        max: this.pulse.max,
        ready: this.pulse.charge >= this.pulse.max,
        armed: this.pulse.armed,
      },
      boss: bossEnemy
        ? {
            hp: bossEnemy.hp,
            max: bossEnemy.maxHp,
            shield: Math.max(0, bossEnemy.shield),
            maxShield: bossEnemy.shieldMax,
            phase: bossEnemy.phase,
          }
        : null,
      notices: this.notices.map((n) => ({ ...n })),
      announcement: this.announcement ? { ...this.announcement } : null,
      canAfford: {
        ranger: this.credits >= TOWERS.ranger.cost,
        bombard: this.credits >= TOWERS.bombard.cost,
        frostwell: this.credits >= TOWERS.frostwell.cost,
        stormcoil: this.credits >= TOWERS.stormcoil.cost,
      },
      stats: {
        kills: this.stats.kills,
        leaks: this.stats.leaks,
        resonance: this.stats.resonance,
        creditsEarned: this.stats.creditsEarned,
        towers: this.stats.towers,
      },
      result: this.result,
      duration: this.time,
      aliveEnemies: this.enemies.filter((e) => !e.dead).length,
      queuedEnemies: Math.max(0, this.spawnQueue.length - this.spawnIndex) + this.enemies.filter((e) => !e.dead).length,
      maxSpeed: this.options.maxSpeed ?? 2,
      light: this.light,
      dayPhase: this.dayPhase,
      nightBoost: this.nightBoost,
      boons: this.boons.slice(),
      boonChoices: this.boonChoices.map((b) => ({ ...b })),
      caches: this.caches.map((c) => ({ id: c.id, x: c.x, y: c.y, kind: c.kind, ttl: c.ttl, maxTtl: c.maxTtl })),
      nextWave2: wave2Def ? previewOf(wave2Def) : null,
      fury: {
        streak: this.fury,
        timer: Math.max(0, this.furyTimer),
        window: GAME.furyWindow,
        next: this.furyNext,
        best: this.furyBest,
      },
    };
  }

  private previewGroups(wave: WaveDef): WavePreviewGroup[] {
    const counts = new Map<EnemyId, number>();
    for (const g of wave.groups) {
      counts.set(g.type, (counts.get(g.type) ?? 0) + g.count);
    }
    if (wave.boss) counts.set('boss', 1);
    return [...counts.entries()].map(([type, count]) => ({
      type,
      name: ENEMIES[type].name,
      count,
    }));
  }
}

function towerOffsetAngle(target: Enemy, start: Vec): number {
  return Math.atan2(target.pos.y - start.y, target.pos.x - start.x);
}

export function towerDef(type: TowerId): TowerDef {
  return TOWERS[type];
}

export function enemyDef(type: EnemyId): EnemyDef {
  return ENEMIES[type];
}
