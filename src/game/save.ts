// Local player progression. No accounts, no backend.

import type { MatchResult } from './sim';
import type { MatchOptions } from './sim';

export interface BestRecord {
  bestWave: number;
  victory: boolean;
  stars: number;
  runs: number;
}

export interface SaveData {
  version: 1;
  shards: number;
  attunements: string[];
  best: Record<string, BestRecord>;
  settings: { music: number; sfx: number };
  totals: { kills: number; runs: number; victories: number; credits: number };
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
    description: '+20% credits from every wave you clear.',
    cost: 50,
    icon: 'coin',
    waveBonus: 1.2,
  },
  {
    id: 'scout',
    name: "Scout's Glass",
    description: 'The wave preview shows two waves ahead, not one.',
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

const KEY = 'riftline.save.v1';

export function defaultSave(): SaveData {
  return {
    version: 1,
    shards: 0,
    attunements: [],
    best: {},
    settings: { music: 0.55, sfx: 0.7 },
    totals: { kills: 0, runs: 0, victories: 0, credits: 0 },
  };
}

export function loadSave(): SaveData {
  if (typeof localStorage === 'undefined') return defaultSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = defaultSave();
    return {
      ...base,
      ...parsed,
      version: 1,
      attunements: Array.isArray(parsed.attunements) ? parsed.attunements.filter((x) => typeof x === 'string') : [],
      best: parsed.best && typeof parsed.best === 'object' ? parsed.best : {},
      settings: {
        music: typeof parsed.settings?.music === 'number' ? parsed.settings.music : base.settings.music,
        sfx: typeof parsed.settings?.sfx === 'number' ? parsed.settings.sfx : base.settings.sfx,
      },
      totals: {
        kills: parsed.totals?.kills ?? 0,
        runs: parsed.totals?.runs ?? 0,
        victories: parsed.totals?.victories ?? 0,
        credits: parsed.totals?.credits ?? 0,
      },
    };
  } catch {
    return defaultSave();
  }
}

export function persistSave(save: SaveData): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage may be unavailable; the run still works.
  }
}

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

export function applyResult(save: SaveData, result: MatchResult): SaveData {
  const prev = save.best[result.mapId];
  const record: BestRecord = {
    bestWave: Math.max(prev?.bestWave ?? 0, result.waves),
    victory: (prev?.victory ?? false) || result.victory,
    stars: Math.max(prev?.stars ?? 0, result.stars),
    runs: (prev?.runs ?? 0) + 1,
  };
  return {
    ...save,
    shards: save.shards + result.shards,
    best: { ...save.best, [result.mapId]: record },
    totals: {
      kills: save.totals.kills + result.kills,
      runs: save.totals.runs + 1,
      victories: save.totals.victories + (result.victory ? 1 : 0),
      credits: save.totals.credits + result.creditsEarned,
    },
  };
}

export function buyAttunement(save: SaveData, id: string): SaveData | null {
  const attunement = ATTUNEMENTS.find((a) => a.id === id);
  if (!attunement) return null;
  if (save.attunements.includes(id)) return null;
  if (save.shards < attunement.cost) return null;
  return {
    ...save,
    shards: save.shards - attunement.cost,
    attunements: [...save.attunements, id],
  };
}
