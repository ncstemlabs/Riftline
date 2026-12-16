// Central balance configuration. Every gameplay value lives here or in maps.ts.

import type { Vec } from './geom';

export type TowerId = 'ranger' | 'bombard' | 'frostwell' | 'stormcoil';
export type BranchId = 'A' | 'B';
export type EnemyId = 'grunt' | 'sprinter' | 'bulwark' | 'shieldbearer' | 'boss';
export type TargetMode = 'first' | 'last' | 'strongest' | 'weakest' | 'closest';
export type AttackKind = 'arrow' | 'cannon' | 'ice' | 'lightning';

export const GAME = {
  startingCredits: 1000,
  coreHealth: 20,
  sellRate: 0.7,
  preWaveTime: 30,
  earlyBonusPerSecond: 4,
  earlyBonusCap: 120,
  autoStartDelay: 20,
  waveClearBonusBase: 30,
  waveClearBonusPerWave: 5,
  maxWaves: 12,
  /** Seconds of daylight in a day before the sun reaches the horizon. */
  daySecondsBase: 46,
  daySecondsPerDay: 3.2,
  /** Extra enemy speed at full night. */
  nightSpeedBonus: 0.22,
  /** Seconds between supply caches during a day. */
  cacheMin: 14,
  cacheMax: 24,
  cacheTtl: 15,
  /** Rift Fury: kills inside this window build a streak; every step pays bonus credits. */
  furyWindow: 4,
  furyStep: 6,
  furyRewardBase: 12,
  furyRewardPerDay: 4,
  pulseMax: 100,
  pulseRadius: 2.7,
  pulseDuration: 5,
  pulseSlow: 0.6,
  bossSlowResist: 0.55,
  starThresholds: [8, 15],
} as const;

export interface TowerStats {
  damage: number;
  fireRate: number;
  range: number;
  projSpeed: number;
  aoe: number;
  slowFactor: number;
  slowDuration: number;
  chain: number;
  chainRange: number;
  chainFalloff: number;
  shots: number;
  cluster: number;
  clusterDamage: number;
  shardDamage: number;
  shardInterval: number;
  shardSplash: number;
  armorPierce: number;
  mark: number;
  markDuration: number;
}

const STAT_KEYS: (keyof TowerStats)[] = [
  'damage',
  'fireRate',
  'range',
  'projSpeed',
  'aoe',
  'slowFactor',
  'slowDuration',
  'chain',
  'chainRange',
  'chainFalloff',
  'shots',
  'cluster',
  'clusterDamage',
  'shardDamage',
  'shardInterval',
  'shardSplash',
  'armorPierce',
  'mark',
  'markDuration',
];

export function baseStats(partial: Partial<TowerStats>): TowerStats {
  const s: TowerStats = {
    damage: 0,
    fireRate: 1,
    range: 3,
    projSpeed: 12,
    aoe: 0,
    slowFactor: 0,
    slowDuration: 0,
    chain: 0,
    chainRange: 0,
    chainFalloff: 0.85,
    shots: 1,
    cluster: 0,
    clusterDamage: 0,
    shardDamage: 0,
    shardInterval: 0,
    shardSplash: 0,
    armorPierce: 0,
    mark: 0,
    markDuration: 0,
  };
  return { ...s, ...partial };
}

export function mergeStats(base: TowerStats, mods: Partial<TowerStats>[]): TowerStats {
  const out = { ...base };
  for (const mod of mods) {
    for (const key of STAT_KEYS) {
      const value = mod[key];
      if (value !== undefined) out[key] = value;
    }
  }
  return out;
}

export interface UpgradeTier {
  name: string;
  cost: number;
  description: string;
  stats: Partial<TowerStats>;
}

export interface Branch {
  id: BranchId;
  name: string;
  tagline: string;
  tiers: UpgradeTier[];
}

export interface TowerDef {
  id: TowerId;
  name: string;
  role: string;
  blurb: string;
  cost: number;
  color: string;
  accent: string;
  attackKind: AttackKind;
  stats: TowerStats;
  branches: [Branch, Branch];
  synergy: string;
}

export const TOWERS: Record<TowerId, TowerDef> = {
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    role: 'Precision',
    blurb: 'A cheap watchtower with a steady hand. Fast, focused single-target fire that marks its prey.',
    cost: 120,
    color: '#8fbf58',
    accent: '#d9b26d',
    attackKind: 'arrow',
    stats: baseStats({
      damage: 10,
      fireRate: 1.15,
      range: 3.6,
      projSpeed: 19,
      mark: 0.15,
      markDuration: 3.5,
    }),
    branches: [
      {
        id: 'A',
        name: 'Sharpshooter',
        tagline: 'One arrow. One vital point.',
        tiers: [
          {
            name: 'Keen Eye',
            cost: 140,
            description: '+7 damage, +0.5 range, 35% armour piercing.',
            stats: { damage: 17, range: 4.1, armorPierce: 0.35, fireRate: 1.1 },
          },
          {
            name: 'Piercing Draw',
            cost: 270,
            description: '+10 damage, 70% armour piercing, +0.4 range.',
            stats: { damage: 27, range: 4.5, armorPierce: 0.7, fireRate: 1.15 },
          },
          {
            name: 'Deadeye',
            cost: 520,
            description: '+19 damage, full armour piercing, marks strike harder.',
            stats: { damage: 46, range: 5.1, armorPierce: 1, fireRate: 1.2, mark: 0.22, markDuration: 4.5 },
          },
        ],
      },
      {
        id: 'B',
        name: 'Rapid Volley',
        tagline: 'The sky turns to splinters.',
        tiers: [
          {
            name: 'Quickdraw',
            cost: 130,
            description: '+0.65 attacks per second.',
            stats: { fireRate: 1.8, damage: 9 },
          },
          {
            name: 'Twin Shot',
            cost: 250,
            description: 'Fires 2 arrows per volley, faster draw.',
            stats: { fireRate: 2.15, shots: 2, damage: 9 },
          },
          {
            name: 'Storm Volley',
            cost: 480,
            description: 'Fires 3 arrows per volley. +0.3 range.',
            stats: { fireRate: 2.5, shots: 3, damage: 10, range: 3.9 },
          },
        ],
      },
    ],
    synergy: 'Marks enemies: marked targets take +15% damage, and +35% from Bombard shells.',
  },
  bombard: {
    id: 'bombard',
    name: 'Bombard',
    role: 'Siege',
    blurb: 'A stone mortar tower. Slow to fire, ruinous to packed ranks and armoured brutes.',
    cost: 240,
    color: '#e08a3c',
    accent: '#c8c3b4',
    attackKind: 'cannon',
    stats: baseStats({
      damage: 26,
      fireRate: 0.48,
      range: 3.9,
      projSpeed: 8,
      aoe: 1.2,
    }),
    branches: [
      {
        id: 'A',
        name: 'Siege Shells',
        tagline: 'Make the earth answer.',
        tiers: [
          {
            name: 'Heavy Powder',
            cost: 220,
            description: '+12 damage, +0.2 blast radius.',
            stats: { damage: 38, aoe: 1.4 },
          },
          {
            name: 'Shock Shells',
            cost: 400,
            description: '+24 damage, bigger blasts, 50% armour piercing.',
            stats: { damage: 62, aoe: 1.65, armorPierce: 0.5 },
          },
          {
            name: 'Rift Breaker',
            cost: 740,
            description: '+38 damage, huge blasts, +0.6 range, 75% armour piercing.',
            stats: { damage: 100, aoe: 1.95, range: 4.5, armorPierce: 0.75 },
          },
        ],
      },
      {
        id: 'B',
        name: 'Clusterburst',
        tagline: 'One shell becomes many.',
        tiers: [
          {
            name: 'Split Casing',
            cost: 210,
            description: 'Explosions throw 2 secondary charges.',
            stats: { damage: 22, aoe: 1.25, cluster: 2, clusterDamage: 12 },
          },
          {
            name: 'Scatter Load',
            cost: 380,
            description: '3 secondary charges, stronger blasts.',
            stats: { damage: 28, aoe: 1.35, cluster: 3, clusterDamage: 17 },
          },
          {
            name: 'Cluster Storm',
            cost: 700,
            description: '4 secondary charges, faster reload, wider blast.',
            stats: { damage: 38, aoe: 1.45, cluster: 4, clusterDamage: 24, fireRate: 0.58 },
          },
        ],
      },
    ],
    synergy: 'Explosive shells deal +30% to chilled enemies and +35% to Ranger-marked enemies.',
  },
  frostwell: {
    id: 'frostwell',
    name: 'Frostwell',
    role: 'Control',
    blurb: 'A frozen shrine that lobs ice at the horde. Chilled enemies crawl, and other towers feast.',
    cost: 190,
    color: '#6fc9e8',
    accent: '#d7f4ff',
    attackKind: 'ice',
    stats: baseStats({
      damage: 7,
      fireRate: 0.95,
      range: 3.3,
      projSpeed: 12,
      slowFactor: 0.44,
      slowDuration: 2.2,
    }),
    branches: [
      {
        id: 'A',
        name: 'Deep Freeze',
        tagline: 'Winter takes root.',
        tiers: [
          {
            name: 'Bitter Winds',
            cost: 180,
            description: 'Chill slows 52% for 2.7s. +2 damage.',
            stats: { slowFactor: 0.52, slowDuration: 2.7, damage: 9 },
          },
          {
            name: 'Hoarfrost',
            cost: 330,
            description: 'Chill slows 62% for 3.3s.',
            stats: { slowFactor: 0.62, slowDuration: 3.3, damage: 12, range: 3.5 },
          },
          {
            name: 'Eternal Winter',
            cost: 610,
            description: 'Chill slows 72% for 4.2s. +0.4 range.',
            stats: { slowFactor: 0.72, slowDuration: 4.2, damage: 16, range: 3.8 },
          },
        ],
      },
      {
        id: 'B',
        name: 'Glacial Shards',
        tagline: 'The crystal bites back.',
        tiers: [
          {
            name: 'Shard Lattice',
            cost: 170,
            description: 'The crystal launches a 18 damage shard every 1.7s.',
            stats: { shardDamage: 18, shardInterval: 1.7 },
          },
          {
            name: 'Splinter Storm',
            cost: 310,
            description: 'Shards hit for 30 and splash a small area.',
            stats: { shardDamage: 30, shardInterval: 1.5, shardSplash: 1 },
          },
          {
            name: 'Crystal Barrage',
            cost: 580,
            description: '48 damage shards every 1.25s with a wider splash.',
            stats: { shardDamage: 48, shardInterval: 1.25, shardSplash: 1.3, damage: 10 },
          },
        ],
      },
    ],
    synergy: 'Chill extends Stormcoil chains by 50% and makes Bombard shells deal +30%.',
  },
  stormcoil: {
    id: 'stormcoil',
    name: 'Stormcoil',
    role: 'Chain',
    blurb: 'A copper coil crackling with captured storm. Lightning leaps from body to body.',
    cost: 260,
    color: '#b58bf5',
    accent: '#ffe08a',
    attackKind: 'lightning',
    stats: baseStats({
      damage: 15,
      fireRate: 0.85,
      range: 3.5,
      chain: 2,
      chainRange: 2,
      chainFalloff: 0.82,
      projSpeed: 40,
    }),
    branches: [
      {
        id: 'A',
        name: 'Arc Cascade',
        tagline: 'Chain the whole horizon.',
        tiers: [
          {
            name: 'Long Arc',
            cost: 220,
            description: 'Chains to 3 extra foes with +0.5 chain reach.',
            stats: { damage: 16, chain: 3, chainRange: 2.5 },
          },
          {
            name: 'Conductor Field',
            cost: 400,
            description: 'Chains to 4 extra foes, +0.4 range.',
            stats: { damage: 17, chain: 4, chainRange: 2.9, range: 3.9 },
          },
          {
            name: 'Skyfall Cascade',
            cost: 720,
            description: 'Chains to 6 extra foes with a much wider arc.',
            stats: { damage: 22, chain: 6, chainRange: 3.3, range: 4.2 },
          },
        ],
      },
      {
        id: 'B',
        name: 'Overcharge',
        tagline: 'Every bolt is a hammer.',
        tiers: [
          {
            name: 'Capacitor Bank',
            cost: 210,
            description: '+13 damage per strike.',
            stats: { damage: 28 },
          },
          {
            name: 'Storm Surge',
            cost: 390,
            description: '+18 more damage, faster discharge.',
            stats: { damage: 46, fireRate: 1 },
          },
          {
            name: 'Rift Thunder',
            cost: 690,
            description: '+28 more damage, additional chain jump.',
            stats: { damage: 74, fireRate: 1.08, chain: 3, chainRange: 2.2 },
          },
        ],
      },
    ],
    synergy: 'Chain range grows 50% when the primary target is chilled.',
  },
};

export const TOWER_ORDER: TowerId[] = ['ranger', 'bombard', 'frostwell', 'stormcoil'];

export const MAX_TIER = 3;

export function towerStats(def: TowerDef, branch: BranchId | null, tier: number): TowerStats {
  const mods: Partial<TowerStats>[] = [];
  if (branch) {
    const b = def.branches.find((x) => x.id === branch);
    if (b) for (let i = 0; i < tier; i++) mods.push(b.tiers[i].stats);
  }
  return mergeStats(def.stats, mods);
}

export interface EnemyDef {
  id: EnemyId;
  name: string;
  blurb: string;
  hp: number;
  speed: number;
  armor: number;
  reward: number;
  radius: number;
  coreDamage: number;
  pulse: number;
  color: string;
  accent: string;
  auraRadius?: number;
  auraReduction?: number;
  shield?: number;
  shieldDelay?: number;
  shieldRegen?: number;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  grunt: {
    id: 'grunt',
    name: 'Grunt',
    blurb: 'A rift-born footsoldier. No tricks, just numbers.',
    hp: 74,
    speed: 0.92,
    armor: 0,
    reward: 15,
    radius: 0.36,
    coreDamage: 1,
    pulse: 5,
    color: '#79b24a',
    accent: '#3f5c23',
  },
  sprinter: {
    id: 'sprinter',
    name: 'Sprinter',
    blurb: 'A smoke-wreathed shade that outruns most towers.',
    hp: 46,
    speed: 1.85,
    armor: 0,
    reward: 13,
    radius: 0.3,
    coreDamage: 1,
    pulse: 4,
    color: '#7a5cc4',
    accent: '#d8c9ff',
  },
  bulwark: {
    id: 'bulwark',
    name: 'Bulwark',
    blurb: 'Living stone. Armour shrugs off small hits.',
    hp: 340,
    speed: 0.48,
    armor: 9,
    reward: 40,
    radius: 0.47,
    coreDamage: 3,
    pulse: 12,
    color: '#8b8071',
    accent: '#ff9d3c',
  },
  shieldbearer: {
    id: 'shieldbearer',
    name: 'Shieldbearer',
    blurb: 'Projects a ward that softens damage for nearby allies.',
    hp: 165,
    speed: 0.74,
    armor: 2,
    reward: 32,
    radius: 0.4,
    coreDamage: 2,
    pulse: 10,
    color: '#7896ae',
    accent: '#d8e8f4',
    auraRadius: 2,
    auraReduction: 0.25,
  },
  boss: {
    id: 'boss',
    name: 'The Rift Guardian',
    blurb: 'A colossal warden of the breach. Shielded, summoning, and furious.',
    hp: 7200,
    speed: 0.38,
    armor: 12,
    reward: 600,
    radius: 0.95,
    coreDamage: 8,
    pulse: 60,
    color: '#b04a6e',
    accent: '#ffd27a',
    shield: 1600,
    shieldDelay: 4.5,
    shieldRegen: 38,
  },
};

export const ENEMY_ORDER: EnemyId[] = ['grunt', 'sprinter', 'bulwark', 'shieldbearer', 'boss'];

export interface SpawnGroup {
  type: EnemyId;
  count: number;
  gap: number;
  delay: number;
}

export interface WaveDef {
  index: number;
  name: string;
  groups: SpawnGroup[];
  boss: boolean;
}

export interface MapFlavor {
  sprinter: number;
  armor: number;
  support: number;
}

interface WaveSeed {
  name: string;
  boss?: boolean;
  groups: { type: EnemyId; count: number; gap: number; delay?: number }[];
}

const WAVE_SEEDS: WaveSeed[] = [
  { name: 'Rift Stirring', groups: [{ type: 'grunt', count: 8, gap: 1 }] },
  { name: 'Green Tide', groups: [{ type: 'grunt', count: 12, gap: 0.85 }] },
  {
    name: 'Quickened Shadows',
    groups: [
      { type: 'grunt', count: 12, gap: 0.8 },
      { type: 'sprinter', count: 4, gap: 0.7, delay: 7 },
    ],
  },
  {
    name: 'Iron Walkers',
    groups: [
      { type: 'grunt', count: 12, gap: 0.75 },
      { type: 'sprinter', count: 6, gap: 0.55, delay: 5 },
    ],
  },
  {
    name: 'Hollow March',
    groups: [
      { type: 'grunt', count: 14, gap: 0.7 },
      { type: 'bulwark', count: 3, gap: 2.2, delay: 4 },
    ],
  },
  {
    name: 'Storm of Claws',
    groups: [
      { type: 'grunt', count: 14, gap: 0.65 },
      { type: 'sprinter', count: 10, gap: 0.45, delay: 6 },
      { type: 'bulwark', count: 4, gap: 2, delay: 3 },
    ],
  },
  {
    name: 'Stone and Shadow',
    groups: [
      { type: 'grunt', count: 16, gap: 0.6 },
      { type: 'sprinter', count: 10, gap: 0.45, delay: 5 },
      { type: 'bulwark', count: 6, gap: 1.8, delay: 4 },
    ],
  },
  {
    name: "Warden's Toll",
    groups: [
      { type: 'grunt', count: 16, gap: 0.55 },
      { type: 'sprinter', count: 8, gap: 0.4, delay: 8 },
      { type: 'bulwark', count: 8, gap: 1.6, delay: 2 },
    ],
  },
  {
    name: 'Shieldwall',
    groups: [
      { type: 'grunt', count: 12, gap: 0.55 },
      { type: 'bulwark', count: 6, gap: 1.8, delay: 4 },
      { type: 'shieldbearer', count: 3, gap: 3, delay: 6 },
    ],
  },
  {
    name: 'Riftfire',
    groups: [
      { type: 'grunt', count: 16, gap: 0.5 },
      { type: 'sprinter', count: 10, gap: 0.35, delay: 6 },
      { type: 'bulwark', count: 8, gap: 1.5, delay: 3 },
      { type: 'shieldbearer', count: 4, gap: 2.6, delay: 10 },
    ],
  },
  {
    name: 'The Last Breath',
    groups: [
      { type: 'grunt', count: 20, gap: 0.45 },
      { type: 'sprinter', count: 12, gap: 0.3, delay: 8 },
      { type: 'bulwark', count: 10, gap: 1.4, delay: 4 },
      { type: 'shieldbearer', count: 6, gap: 2.2, delay: 12 },
    ],
  },
  {
    name: 'The Rift Guardian',
    boss: true,
    groups: [
      { type: 'grunt', count: 10, gap: 0.65, delay: 14 },
      { type: 'sprinter', count: 6, gap: 0.55, delay: 18 },
      { type: 'bulwark', count: 4, gap: 2, delay: 22 },
      { type: 'shieldbearer', count: 3, gap: 3, delay: 26 },
    ],
  },
];

export function buildWaves(flavor: MapFlavor): WaveDef[] {
  return WAVE_SEEDS.map((seed, idx) => {
    const groups = seed.groups.map((g) => {
      let count = g.count;
      if (g.type === 'sprinter') count = Math.max(1, Math.round(g.count * flavor.sprinter));
      if (g.type === 'bulwark') count = Math.max(1, Math.round(g.count * flavor.armor));
      if (g.type === 'shieldbearer') count = Math.max(1, Math.round(g.count * flavor.support));
      return { type: g.type, count, gap: g.gap, delay: g.delay ?? 0 };
    });
    return { index: idx + 1, name: seed.name, groups, boss: !!seed.boss };
  });
}

export function waveHpScale(wave: number): number {
  return 1 + 0.055 * (wave - 1);
}

export function waveRewardScale(wave: number): number {
  return 1 + 0.025 * (wave - 1);
}

export interface EnemyPreviewStats {
  hp: number;
  armor: number;
  speed: number;
  reward: number;
}

/**
 * Exact stats an enemy of `type` gets on a given day index (1-based) on a map.
 * Shared by spawn logic and the Day Intel sheet so both always agree.
 */
export function enemyPreviewStats(type: EnemyId, wave: number, map: Pick<MapDef, 'hpMod' | 'rewardMod'>): EnemyPreviewStats {
  const def = ENEMIES[type];
  const isBoss = type === 'boss';
  const hpScale = isBoss ? map.hpMod : waveHpScale(wave) * map.hpMod;
  return {
    hp: Math.round(def.hp * hpScale),
    armor: Math.round(def.armor * (1 + 0.035 * (wave - 1))),
    speed: def.speed,
    reward: Math.round(def.reward * map.rewardMod * waveRewardScale(wave)),
  };
}

export const TARGET_MODES: { id: TargetMode; label: string; hint: string }[] = [
  { id: 'first', label: 'First', hint: 'Furthest along the path' },
  { id: 'last', label: 'Last', hint: 'Closest to the rift entrance' },
  { id: 'strongest', label: 'Strongest', hint: 'Highest current health' },
  { id: 'weakest', label: 'Weakest', hint: 'Lowest current health' },
  { id: 'closest', label: 'Closest', hint: 'Nearest to this tower' },
];

export interface MapModifier {
  hp: number;
  reward: number;
}

export interface StreamDef {
  points: Vec[];
  width: number;
  kind: 'water' | 'lava' | 'ice';
}

export interface PondDef {
  x: number;
  y: number;
  r: number;
  kind: 'water' | 'lava' | 'ice';
}

export interface MapDef {
  id: string;
  name: string;
  biome: string;
  blurb: string;
  difficulty: number;
  hpMod: number;
  rewardMod: number;
  path: Vec[];
  core: Vec;
  streams: StreamDef[];
  ponds: PondDef[];
  palette: Record<string, string>;
  ambient: 'pollen' | 'leaves' | 'snow' | 'ember';
  seed: number;
  flavor: MapFlavor;
  waves: WaveDef[];
  track: import('./geom').Track;
  pads: Vec[];
  bounds: { x0: number; y0: number; x1: number; y1: number };
  decorations: DecorationSpec[];
}

export interface DecorationSpec {
  x: number;
  y: number;
  type: string;
  scale: number;
  variant: number;
  flip: boolean;
}

export const RESONANCE = {
  markRangerBonus: 0.35,
  chillBombardBonus: 0.3,
  chillChainBonus: 0.5,
  markGenericBonus: 0.15,
} as const;

// ------------------------------------------------------------------ Rift Boons
export type BoonRarity = 'common' | 'rare' | 'epic';

export interface BoonDef {
  id: string;
  name: string;
  blurb: string;
  rarity: BoonRarity;
  icon: 'sword' | 'speed' | 'target' | 'coin' | 'heart' | 'pulse' | 'wave' | 'sound' | 'trophy' | 'star';
}

/** Free blessings drafted at dawn. Each one bends the whole run, not one tower. */
export const BOONS: BoonDef[] = [
  { id: 'honed', name: 'Honed Edges', blurb: 'Every tower deals +12% damage.', rarity: 'common', icon: 'sword' },
  { id: 'rhythm', name: 'Battle Rhythm', blurb: 'Every tower attacks 10% faster.', rarity: 'common', icon: 'speed' },
  { id: 'farsight', name: 'Far Sight', blurb: 'Every tower gains +10% range.', rarity: 'common', icon: 'target' },
  { id: 'warchest', name: 'War Chest', blurb: 'Enemies drop +15% more credits.', rarity: 'common', icon: 'coin' },
  { id: 'aegis', name: 'Aegis Runes', blurb: 'Repair 3 core integrity and raise the core maximum by 3.', rarity: 'common', icon: 'heart' },
  { id: 'wellspring', name: 'Wellspring', blurb: 'Kills charge Core Pulse 30% faster.', rarity: 'common', icon: 'pulse' },
  { id: 'tithe', name: 'Rift Tithe', blurb: 'Each day you survive pays 9% interest on your credits, up to 140.', rarity: 'rare', icon: 'coin' },
  { id: 'deepcold', name: 'Deep Cold', blurb: 'Chilled enemies take +14% damage from every source.', rarity: 'rare', icon: 'wave' },
  { id: 'lantern', name: 'Night Lantern', blurb: 'Enemies no longer speed up as night falls.', rarity: 'rare', icon: 'star' },
  { id: 'glass', name: "Sniper's Glass", blurb: '+22% tower range and +8% tower damage.', rarity: 'rare', icon: 'target' },
  { id: 'bounty', name: 'Banner of Bounty', blurb: 'Clearing a day pays +30% more credits.', rarity: 'rare', icon: 'trophy' },
  { id: 'overdrive', name: 'Overdrive', blurb: '+18% damage and +12% attack speed.', rarity: 'epic', icon: 'sound' },
  { id: 'starlit', name: 'Starlit Ward', blurb: '+2 core integrity, +14% damage, and night is 5 seconds longer in coming.', rarity: 'epic', icon: 'star' },
  { id: 'goldrush', name: 'Gold Rush', blurb: 'Enemies drop +30% credits and each cleared day pays +15% more.', rarity: 'epic', icon: 'coin' },
];

export const BOONS_BY_ID: Record<string, BoonDef> = Object.fromEntries(BOONS.map((b) => [b.id, b]));

export function boonMult(boons: string[], id: string): number {
  if (!boons.includes(id)) return 0;
  return boons.filter((b) => b === id).length;
}
