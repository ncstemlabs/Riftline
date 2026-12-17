// Player progression, local persistence and the resume-a-run record.
// Local data is mirrored into IndexedDB and a backup slot so one bad write
// never wipes progress. Cross-browser sync lives in sync.ts.

import type { MatchResult, MatchOptions } from './sim';
import { MAPS } from './maps';

export interface BestRecord {
  bestWave: number;
  victory: boolean;
  stars: number;
  runs: number;
}

export interface SaveSettings {
  music: number;
  sfx: number;
  screenShake: boolean;
  haptics: boolean;
}

export interface SaveTotals {
  kills: number;
  runs: number;
  victories: number;
  credits: number;
  bestFury: number;
  bestCaches: number;
  bestBoons: number;
}

export interface SaveData {
  version: 2;
  /** Last local change. Cloud sync uses it to pick the newer save. */
  updatedAt: number;
  shards: number;
  attunements: string[];
  best: Record<string, BestRecord>;
  settings: SaveSettings;
  totals: SaveTotals;
  achievements: string[];
}

export type AttunementIcon = 'coin' | 'pulse' | 'heart' | 'sell' | 'play' | 'wave' | 'sound';

export interface Attunement {
  id: string;
  name: string;
  description: string;
  cost: number;
  icon: AttunementIcon;
  bonusCredits?: number;
  bonusCore?: number;
  pulseRate?: number;
  sellRate?: number;
  maxSpeed?: number;
  earlyBonusMult?: number;
  waveBonus?: number;
  waveIntel?: boolean;
}

/** Permanent upgrades bought with Rift Shards. None of them add raw damage. */
export const ATTUNEMENTS: Attunement[] = [
  {
    id: 'reservoir',
    name: 'Rift Reservoir',
    description: 'Begin every battle with +150 credits.',
    cost: 30,
    icon: 'coin',
    bonusCredits: 150,
  },
  {
    id: 'conduit',
    name: 'Pulse Conduit',
    description: 'Core Pulse charges 25% faster from kills.',
    cost: 40,
    icon: 'pulse',
    pulseRate: 1.25,
  },
  {
    id: 'plating',
    name: 'Core Plating',
    description: '+3 maximum core integrity.',
    cost: 55,
    icon: 'heart',
    bonusCore: 3,
  },
  {
    id: 'salvage',
    name: 'Salvage Rites',
    description: 'Sell a tower back for 85% of its cost instead of 70%.',
    cost: 40,
    icon: 'sell',
    sellRate: 0.85,
  },
  {
    id: 'tempo',
    name: 'Overclocked Rift',
    description: 'Unlocks the 3× battle speed setting.',
    cost: 35,
    icon: 'play',
    maxSpeed: 3,
  },
  {
    id: 'ledger',
    name: "Warden's Ledger",
    description: '+20% credits from every day you clear.',
    cost: 50,
    icon: 'coin',
    waveBonus: 1.2,
  },
  {
    id: 'scout',
    name: "Scout's Glass",
    description: 'The day preview shows two days ahead, not one.',
    cost: 25,
    icon: 'wave',
    waveIntel: true,
  },
  {
    id: 'horn',
    name: 'Rally Horn',
    description: 'Early-start bonuses are 50% larger.',
    cost: 35,
    icon: 'sound',
    earlyBonusMult: 1.5,
  },
];

export type AchievementIcon = 'trophy' | 'star' | 'map' | 'flame' | 'coin' | 'pulse' | 'sword' | 'heart' | 'shield';

export interface AchievementDef {
  id: string;
  name: string;
  blurb: string;
  reward: number;
  icon: AchievementIcon;
  goal: (save: SaveData) => { value: number; target: number };
}

const clearedMaps = (save: SaveData): number => MAPS.filter((m) => save.best[m.id]?.victory).length;
const starredMaps = (save: SaveData): number => MAPS.filter((m) => (save.best[m.id]?.stars ?? 0) >= 3).length;
const bestStarCount = (save: SaveData): number => Math.max(0, ...Object.values(save.best).map((b) => b.stars ?? 0));

/** Warden's log: long-term goals. Each one pays Rift Shards once. */
export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_victory',
    name: 'First Dawn',
    blurb: 'Win a battle and break the Rift Guardian.',
    reward: 15,
    icon: 'trophy',
    goal: (s) => ({ value: s.totals.victories > 0 || MAPS.some((m) => s.best[m.id]?.victory) ? 1 : 0, target: 1 }),
  },
  {
    id: 'three_stars',
    name: 'Flawless Watch',
    blurb: 'Earn three stars on any battlefield.',
    reward: 25,
    icon: 'star',
    goal: (s) => ({ value: bestStarCount(s) >= 3 ? 1 : 0, target: 1 }),
  },
  {
    id: 'world_warden',
    name: 'World Warden',
    blurb: 'Clear all four battlefields.',
    reward: 60,
    icon: 'map',
    goal: (s) => ({ value: clearedMaps(s), target: MAPS.length }),
  },
  {
    id: 'all_stars',
    name: 'Living Legend',
    blurb: 'Earn three stars on all four battlefields.',
    reward: 50,
    icon: 'shield',
    goal: (s) => ({ value: starredMaps(s), target: MAPS.length }),
  },
  {
    id: 'fury_12',
    name: 'Rift Inferno',
    blurb: 'Reach a Rift Fury streak of ×12 in one run.',
    reward: 20,
    icon: 'flame',
    goal: (s) => ({ value: s.totals.bestFury, target: 12 }),
  },
  {
    id: 'cache_hunter',
    name: 'Crate Runner',
    blurb: 'Claim five supply caches in one run.',
    reward: 15,
    icon: 'coin',
    goal: (s) => ({ value: s.totals.bestCaches, target: 5 }),
  },
  {
    id: 'boon_taker',
    name: 'Blessed Warden',
    blurb: 'Hold five Rift Boons in one run.',
    reward: 15,
    icon: 'heart',
    goal: (s) => ({ value: s.totals.bestBoons, target: 5 }),
  },
  {
    id: 'slayer_1000',
    name: 'Rift Breaker',
    blurb: 'Defeat 1,000 enemies in total.',
    reward: 25,
    icon: 'sword',
    goal: (s) => ({ value: s.totals.kills, target: 1000 }),
  },
  {
    id: 'veteran_25',
    name: 'Seasoned Warden',
    blurb: 'Complete 25 deployments.',
    reward: 25,
    icon: 'pulse',
    goal: (s) => ({ value: s.totals.runs, target: 25 }),
  },
  {
    id: 'full_armory',
    name: 'Fully Attuned',
    blurb: 'Buy every Rift attunement.',
    reward: 35,
    icon: 'star',
    goal: (s) => ({ value: ATTUNEMENTS.filter((a) => s.attunements.includes(a.id)).length, target: ATTUNEMENTS.length }),
  },
];

const ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));

const KEY = 'riftline.save.v1';
const BACKUP_KEY = 'riftline.save.backup.v1';
const RUN_KEY = 'riftline.run.v1';
const DB_NAME = 'riftline-storage-v1';
const DB_STORE = 'kv';

// ------------------------------------------------------------ IndexedDB mirror

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  const value = await new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  return value;
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

// --------------------------------------------------------------- normalising

function asNumber(value: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function asInt(value: unknown, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return Math.round(asNumber(value, fallback, min, max));
}

export function defaultSave(): SaveData {
  return {
    version: 2,
    updatedAt: 0,
    shards: 0,
    attunements: [],
    best: {},
    settings: { music: 0.55, sfx: 0.7, screenShake: true, haptics: true },
    totals: { kills: 0, runs: 0, victories: 0, credits: 0, bestFury: 0, bestCaches: 0, bestBoons: 0 },
    achievements: [],
  };
}

/** Accepts any older or partial save and returns a complete, safe SaveData. */
export function normalizeSave(input: unknown): SaveData {
  const base = defaultSave();
  if (!input || typeof input !== 'object') return base;
  const p = input as Partial<SaveData> & Record<string, unknown>;
  const attunementIds = new Set(ATTUNEMENTS.map((a) => a.id));
  const rawBest = p.best && typeof p.best === 'object' ? (p.best as Record<string, unknown>) : {};
  const best: Record<string, BestRecord> = {};
  for (const [mapId, value] of Object.entries(rawBest)) {
    if (!value || typeof value !== 'object') continue;
    const r = value as Partial<BestRecord>;
    best[mapId] = {
      bestWave: asInt(r.bestWave, 0, 0, 12),
      victory: r.victory === true,
      stars: asInt(r.stars, 0, 0, 3),
      runs: asInt(r.runs, 0, 0, 1_000_000),
    };
  }
  const s = (p.settings ?? {}) as Partial<SaveSettings>;
  // Older v1 saves kept runs and victories only inside each map record.
  const legacyRuns = Object.values(best).reduce((sum, record) => sum + record.runs, 0);
  const legacyVictories = Object.values(best).filter((record) => record.victory).length;
  const t = (p.totals && typeof p.totals === 'object' ? p.totals : { runs: legacyRuns, victories: legacyVictories }) as Partial<SaveTotals>;
  const achievements = Array.isArray(p.achievements)
    ? [...new Set(p.achievements.filter((x): x is string => typeof x === 'string' && ACHIEVEMENT_IDS.has(x)))]
    : [];
  return {
    version: 2,
    updatedAt: asInt(p.updatedAt, 0, 0),
    shards: asInt(p.shards, 0, 0, 10_000_000),
    attunements: Array.isArray(p.attunements)
      ? [...new Set(p.attunements.filter((x): x is string => typeof x === 'string' && attunementIds.has(x)))]
      : [],
    best,
    settings: {
      music: asNumber(s.music, base.settings.music, 0, 1),
      sfx: asNumber(s.sfx, base.settings.sfx, 0, 1),
      screenShake: s.screenShake !== false,
      haptics: s.haptics !== false,
    },
    totals: {
      kills: asInt(t.kills, 0, 0, 1_000_000_000),
      runs: asInt(t.runs, 0, 0, 1_000_000_000),
      victories: asInt(t.victories, 0, 0, 1_000_000_000),
      credits: asInt(t.credits, 0, 0, 1_000_000_000_000),
      bestFury: asInt(t.bestFury, 0, 0, 1_000_000),
      bestCaches: asInt(t.bestCaches, 0, 0, 1_000_000),
      bestBoons: asInt(t.bestBoons, 0, 0, 1_000_000),
    },
    achievements,
  };
}

export function touchSave(save: SaveData, now = Date.now()): SaveData {
  return { ...save, updatedAt: now };
}

export function hasProgress(save: SaveData): boolean {
  return (
    save.totals.runs > 0 ||
    save.totals.victories > 0 ||
    save.totals.kills > 0 ||
    save.shards > 0 ||
    save.attunements.length > 0 ||
    save.achievements.length > 0 ||
    Object.keys(save.best).length > 0
  );
}

// ------------------------------------------------------------------ local save

function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeSave(parsed);
  } catch {
    return null;
  }
}

export function loadSave(): SaveData {
  if (typeof localStorage === 'undefined') return defaultSave();
  try {
    const primary = parseSave(localStorage.getItem(KEY));
    if (primary) return primary;
    const backup = parseSave(localStorage.getItem(BACKUP_KEY));
    if (backup) {
      // Heal the main slot from the backup so the next load is normal again.
      try {
        localStorage.setItem(KEY, JSON.stringify(backup));
      } catch {
        // ignore
      }
      return backup;
    }
  } catch {
    // localStorage can be blocked (private mode, sandboxed frame).
  }
  return defaultSave();
}

/** Last-resort recovery when the synchronous local slots were cleared. */
export async function recoverSaveFromIdb(): Promise<SaveData | null> {
  const stored = await idbGet<unknown>(KEY);
  if (!stored || typeof stored !== 'object') return null;
  const save = normalizeSave(stored);
  // A stamped save can hold settings only; a fresh unstamped save has nothing to restore.
  return hasProgress(save) || save.updatedAt > 0 ? save : null;
}

export function persistSave(save: SaveData): void {
  const json = JSON.stringify(save);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEY, json);
      localStorage.setItem(BACKUP_KEY, json);
    } catch {
      // Storage may be unavailable or full; IndexedDB below is the second try.
    }
  }
  void idbSet(KEY, save);
}

// ------------------------------------------------------------------- active run

export interface StoredRunSummary {
  day: number;
  phase: 'prep' | 'wave';
  coreHp: number;
  coreMax: number;
}

/** A battle in progress, kept locally so closing the app does not lose the run. */
export interface StoredRun {
  v: 1;
  mapId: string;
  savedAt: number;
  summary: StoredRunSummary;
  state: unknown;
}

function normalizeRun(raw: unknown): StoredRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<StoredRun>;
  if (r.v !== 1 || typeof r.mapId !== 'string' || !r.state || typeof r.state !== 'object') return null;
  if (!MAPS.some((m) => m.id === r.mapId)) return null;
  const sm = (r.summary ?? {}) as Partial<StoredRunSummary>;
  const phase = sm.phase === 'wave' ? 'wave' : 'prep';
  return {
    v: 1,
    mapId: r.mapId,
    savedAt: asInt(r.savedAt, 0, 0),
    summary: {
      day: asInt(sm.day, 1, 1, 12),
      phase,
      coreHp: asInt(sm.coreHp, 0, 0, 1000),
      coreMax: asInt(sm.coreMax, 20, 1, 1000),
    },
    state: r.state,
  };
}

export function loadRun(): StoredRun | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    return normalizeRun(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function recoverRunFromIdb(): Promise<StoredRun | null> {
  const raw = await idbGet<unknown>(RUN_KEY);
  return normalizeRun(raw);
}

export function saveRun(run: StoredRun): void {
  const safe = normalizeRun(run);
  if (!safe) return;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(RUN_KEY, JSON.stringify(safe));
    } catch {
      // ignore
    }
  }
  void idbSet(RUN_KEY, safe);
}

export function clearRun(): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(RUN_KEY);
    } catch {
      // ignore
    }
  }
  void idbDelete(RUN_KEY);
}

// -------------------------------------------------------------- match rewards

export function matchOptions(save: SaveData): MatchOptions {
  const active = ATTUNEMENTS.filter((a) => save.attunements.includes(a.id));
  return {
    bonusCredits: active.reduce((s, a) => s + (a.bonusCredits ?? 0), 0),
    bonusCore: active.reduce((s, a) => s + (a.bonusCore ?? 0), 0),
    pulseRate: active.reduce((s, a) => s * (a.pulseRate ?? 1), 1),
    sellRate: active.reduce((s, a) => Math.max(s, a.sellRate ?? 0), 0) || undefined,
    maxSpeed: active.reduce((s, a) => Math.max(s, a.maxSpeed ?? 0), 2),
    earlyBonusMult: active.reduce((s, a) => s * (a.earlyBonusMult ?? 1), 1),
    waveBonus: active.reduce((s, a) => s * (a.waveBonus ?? 1), 1),
    waveIntel: active.some((a) => a.waveIntel),
  };
}

export function applyResult(save: SaveData, result: MatchResult, now = Date.now()): SaveData {
  const prev = save.best[result.mapId];
  const record: BestRecord = {
    bestWave: Math.max(prev?.bestWave ?? 0, result.waves),
    victory: (prev?.victory ?? false) || result.victory,
    stars: Math.max(prev?.stars ?? 0, result.stars),
    runs: (prev?.runs ?? 0) + 1,
  };
  return {
    ...save,
    updatedAt: now,
    shards: save.shards + result.shards,
    best: { ...save.best, [result.mapId]: record },
    totals: {
      kills: save.totals.kills + result.kills,
      runs: save.totals.runs + 1,
      victories: save.totals.victories + (result.victory ? 1 : 0),
      credits: save.totals.credits + result.creditsEarned,
      bestFury: Math.max(save.totals.bestFury, result.furyBest ?? 0),
      bestCaches: Math.max(save.totals.bestCaches, result.caches ?? 0),
      bestBoons: Math.max(save.totals.bestBoons, result.boons?.length ?? 0),
    },
  };
}

export function buyAttunement(save: SaveData, id: string, now = Date.now()): SaveData | null {
  const attunement = ATTUNEMENTS.find((a) => a.id === id);
  if (!attunement) return null;
  if (save.attunements.includes(id)) return null;
  if (save.shards < attunement.cost) return null;
  return {
    ...save,
    updatedAt: now,
    shards: save.shards - attunement.cost,
    attunements: [...save.attunements, id],
  };
}

/** Unlocks every achievement whose goal is met. Payout happens exactly once. */
export function collectAchievements(save: SaveData, now = Date.now()): { save: SaveData; unlocked: AchievementDef[] } {
  let next = save;
  const unlocked: AchievementDef[] = [];
  for (const achievement of ACHIEVEMENTS) {
    if (next.achievements.includes(achievement.id)) continue;
    const { value, target } = achievement.goal(next);
    if (value >= target) {
      next = {
        ...next,
        updatedAt: now,
        achievements: [...next.achievements, achievement.id],
        shards: next.shards + achievement.reward,
      };
      unlocked.push(achievement);
    }
  }
  return { save: unlocked.length > 0 ? next : save, unlocked };
}
