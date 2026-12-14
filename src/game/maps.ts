// Four hand-authored battlefields. Layouts, palettes and decor differ per map.

import {
  GAME,
  buildWaves,
  type DecorationSpec,
  type MapDef,
  type MapFlavor,
  type StreamDef,
  type PondDef,
} from './config';
import {
  closestOnTrack,
  dist,
  distToPolyline,
  insideRoundedRect,
  makeTrack,
  rng,
  sampleTrack,
  seedFromString,
  type Track,
  type Vec,
} from './geom';

const BOUNDS = { x0: 0.7, y0: 0.7, x1: 17.3, y1: 17.3 };

const FOREST_STREAM: StreamDef = {
  points: [
    { x: 0.5, y: 0.6 },
    { x: 1.7, y: 4.4 },
    { x: 0.9, y: 8.6 },
    { x: 1.9, y: 12.6 },
    { x: 0.7, y: 17.4 },
  ],
  width: 0.8,
  kind: 'water',
};

const FROST_STREAM: StreamDef = {
  points: [
    { x: 0.8, y: 13.2 },
    { x: 2.8, y: 15.1 },
    { x: 2.2, y: 17.4 },
  ],
  width: 0.6,
  kind: 'ice',
};

const EMBER_STREAM: StreamDef = {
  points: [
    { x: 1.0, y: 6.2 },
    { x: 2.4, y: 9.4 },
    { x: 1.7, y: 12.2 },
    { x: 0.8, y: 14.4 },
  ],
  width: 0.62,
  kind: 'lava',
};

const FOREST_PALETTE: Record<string, string> = {
  skyTop: '#071411',
  skyBottom: '#143126',
  bgGlow: '#2f6b45',
  grassA: '#6f9f3e',
  grassB: '#628f36',
  grassC: '#7cae49',
  grassSpeck: '#8fc45a',
  grassEdge: '#4b7229',
  pathFill: '#c3a173',
  pathFill2: '#b58f61',
  pathEdge: '#7d5c3a',
  pathLight: '#ddc398',
  pathPebble: '#9b7b52',
  pathMark: '#d9bb8d',
  cliffTop: '#5d7a3a',
  cliffMid: '#6b5535',
  cliffBottom: '#3d3122',
  cliffDeep: '#241d15',
  stoneA: '#a7a89a',
  stoneB: '#7f8275',
  stoneRim: '#5c6156',
  stoneLight: '#c7c8b8',
  water: '#4d9bb0',
  waterDeep: '#2c6f86',
  waterLight: '#8fd6df',
  foam: '#d9f7f5',
  trunk: '#6b4a2d',
  leafA: '#3f7a2e',
  leafB: '#5b9c3a',
  leafC: '#2d5d24',
  leafGlow: '#8cc95a',
  rockA: '#7f7c6c',
  rockB: '#5f5f52',
  rockLight: '#a8a692',
  accent: '#8fe08a',
};

const AUTUMN_PALETTE: Record<string, string> = {
  skyTop: '#1a0f0a',
  skyBottom: '#3a2415',
  bgGlow: '#7a4a24',
  grassA: '#b0873f',
  grassB: '#9c7434',
  grassC: '#c29a4c',
  grassSpeck: '#d4ad60',
  grassEdge: '#7c5827',
  pathFill: '#c2b6a0',
  pathFill2: '#ad9f88',
  pathEdge: '#6f6252',
  pathLight: '#ded3bd',
  pathPebble: '#8a7d68',
  pathMark: '#c9bda6',
  cliffTop: '#8a6434',
  cliffMid: '#71512c',
  cliffBottom: '#3f2b17',
  cliffDeep: '#251910',
  stoneA: '#a89e8b',
  stoneB: '#837967',
  stoneRim: '#5c5344',
  stoneLight: '#ccc2ad',
  water: '#5da0a0',
  waterDeep: '#3a7375',
  waterLight: '#a8dcd6',
  foam: '#e8fbf6',
  trunk: '#6d4326',
  leafA: '#c9662a',
  leafB: '#d98a34',
  leafC: '#a33b1f',
  leafGlow: '#f0b259',
  rockA: '#8a7f6c',
  rockB: '#665c4b',
  rockLight: '#b0a58c',
  accent: '#ffb066',
};

const FROST_PALETTE: Record<string, string> = {
  skyTop: '#08131e',
  skyBottom: '#122a3a',
  bgGlow: '#3b6f8a',
  grassA: '#dbe8f2',
  grassB: '#cbdaE8',
  grassC: '#eaf3fa',
  grassSpeck: '#ffffff',
  grassEdge: '#a9c0d4',
  pathFill: '#c4dcea',
  pathFill2: '#aecad9',
  pathEdge: '#7e9aab',
  pathLight: '#eaf7ff',
  pathPebble: '#9bb4c2',
  pathMark: '#cfe3ee',
  cliffTop: '#c3d6e4',
  cliffMid: '#6d8798',
  cliffBottom: '#354a5c',
  cliffDeep: '#1e2e3c',
  stoneA: '#a6bcca',
  stoneB: '#8198a8',
  stoneRim: '#5b7282',
  stoneLight: '#d4e4ee',
  water: '#7fcfe0',
  waterDeep: '#4a9db4',
  waterLight: '#c9f5ff',
  foam: '#f0ffff',
  trunk: '#5b6b73',
  leafA: '#2f5a63',
  leafB: '#437a80',
  leafC: '#214249',
  leafGlow: '#9fd8de',
  rockA: '#8ba0ae',
  rockB: '#617887',
  rockLight: '#c2d3dd',
  accent: '#a8ecff',
};

const EMBER_PALETTE: Record<string, string> = {
  skyTop: '#0d0708',
  skyBottom: '#2a1412',
  bgGlow: '#84341a',
  grassA: '#5a423a',
  grassB: '#4c3730',
  grassC: '#674b40',
  grassSpeck: '#7c5a4a',
  grassEdge: '#382621',
  pathFill: '#7d6353',
  pathFill2: '#6b5346',
  pathEdge: '#3a2a24',
  pathLight: '#94796a',
  pathPebble: '#4f3a31',
  pathMark: '#a08574',
  cliffTop: '#4a3832',
  cliffMid: '#3a2a26',
  cliffBottom: '#231816',
  cliffDeep: '#140e0d',
  stoneA: '#6b5b55',
  stoneB: '#4e413d',
  stoneRim: '#332926',
  stoneLight: '#8a7670',
  water: '#ff7a2e',
  waterDeep: '#c2400f',
  waterLight: '#ffc061',
  foam: '#fff0b0',
  trunk: '#3a2a27',
  leafA: '#3b2b2b',
  leafB: '#553a2f',
  leafC: '#241a19',
  leafGlow: '#ff9a4a',
  rockA: '#5b4740',
  rockB: '#3e2f2b',
  rockLight: '#7a5f52',
  accent: '#ff9a4a',
};

const DECOR_MIX: Record<string, string[]> = {
  forest: [
    'pine',
    'pine',
    'pine',
    'oak',
    'oak',
    'bush',
    'bush',
    'rock',
    'rock',
    'mushroom',
    'fern',
    'flowers',
    'flowers',
    'stump',
  ],
  autumn: [
    'maple',
    'maple',
    'maple',
    'maple',
    'bush',
    'bush',
    'rock',
    'pumpkin',
    'grassTuft',
    'grassTuft',
    'flowers',
    'stump',
    'maple',
    'rock',
  ],
  frost: [
    'snowPine',
    'snowPine',
    'snowPine',
    'boulder',
    'boulder',
    'iceCrystal',
    'iceCrystal',
    'deadTree',
    'deadTree',
    'snowDrift',
    'snowDrift',
    'snowBush',
    'snowDrift',
    'snowPine',
  ],
  ember: [
    'obsidian',
    'obsidian',
    'obsidian',
    'emberTree',
    'emberTree',
    'lavaRock',
    'lavaRock',
    'crystal',
    'crystal',
    'ashBush',
    'ashBush',
    'deadTree',
    'ashBush',
    'lavaRock',
  ],
};

interface MapSeed {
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
  ambient: MapDef['ambient'];
  flavor: MapFlavor;
}

const MAP_SEEDS: MapSeed[] = [
  {
    id: 'enchanted-forest',
    name: 'Enchanted Forest',
    biome: 'Verdant woodland',
    blurb: 'Old roots and older magic. The first rift split open beneath the mossy eaves.',
    difficulty: 1,
    hpMod: 1,
    rewardMod: 1,
    path: [
      { x: 0.2, y: 4.2 },
      { x: 4.6, y: 4.2 },
      { x: 7.0, y: 7.0 },
      { x: 3.4, y: 9.4 },
      { x: 4.4, y: 13.0 },
      { x: 8.6, y: 13.7 },
      { x: 12.6, y: 10.8 },
      { x: 14.8, y: 6.6 },
      { x: 17.0, y: 9.6 },
      { x: 14.2, y: 13.9 },
      { x: 15.2, y: 16.6 },
      { x: 11.4, y: 16.2 },
      { x: 9.0, y: 16.5 },
    ],
    core: { x: 9.0, y: 16.5 },
    streams: [FOREST_STREAM],
    ponds: [],
    palette: FOREST_PALETTE,
    ambient: 'pollen',
    flavor: { sprinter: 1, armor: 1, support: 1 },
  },
  {
    id: 'autumn-valley',
    name: 'Autumn Valley',
    biome: 'Amber hills',
    blurb: 'A long, winding trade road through golden groves. Fast shades love the open lanes.',
    difficulty: 2,
    hpMod: 1.06,
    rewardMod: 1.04,
    path: [
      { x: 0.3, y: 3.0 },
      { x: 6.0, y: 3.0 },
      { x: 9.6, y: 5.0 },
      { x: 12.4, y: 3.4 },
      { x: 15.6, y: 5.4 },
      { x: 14.0, y: 8.6 },
      { x: 9.0, y: 8.2 },
      { x: 5.2, y: 9.8 },
      { x: 3.4, y: 13.4 },
      { x: 7.6, y: 15.2 },
      { x: 12.0, y: 14.4 },
      { x: 15.0, y: 16.0 },
    ],
    core: { x: 15.0, y: 16.0 },
    streams: [],
    ponds: [{ x: 11.0, y: 12.2, r: 1.85, kind: 'water' }],
    palette: AUTUMN_PALETTE,
    ambient: 'leaves',
    flavor: { sprinter: 1.3, armor: 0.9, support: 1 },
  },
  {
    id: 'frostbound-peak',
    name: 'Frostbound Peak',
    biome: 'Frozen summit',
    blurb: 'Switchbacks carved into blue ice. The cold crawls into armour and slows the brave.',
    difficulty: 3,
    hpMod: 1.12,
    rewardMod: 1.1,
    path: [
      { x: 0.4, y: 2.2 },
      { x: 14.0, y: 2.4 },
      { x: 15.6, y: 5.2 },
      { x: 12.8, y: 7.6 },
      { x: 7.0, y: 6.6 },
      { x: 3.0, y: 7.0 },
      { x: 2.2, y: 10.6 },
      { x: 6.2, y: 10.4 },
      { x: 10.4, y: 9.4 },
      { x: 14.6, y: 10.0 },
      { x: 15.6, y: 12.8 },
      { x: 11.6, y: 14.4 },
      { x: 6.6, y: 14.0 },
      { x: 5.6, y: 16.4 },
      { x: 9.0, y: 17.0 },
    ],
    core: { x: 9.0, y: 17.0 },
    streams: [FROST_STREAM],
    ponds: [{ x: 8.8, y: 12.2, r: 1.35, kind: 'ice' }],
    palette: FROST_PALETTE,
    ambient: 'snow',
    flavor: { sprinter: 0.9, armor: 1.3, support: 1.1 },
  },
  {
    id: 'emberlands',
    name: 'Emberlands',
    biome: 'Ashen caldera',
    blurb: 'A cracked basalt maze above a sleeping furnace. Only the strongest wardens still walk here.',
    difficulty: 4,
    hpMod: 1.2,
    rewardMod: 1.16,
    path: [
      { x: 17.2, y: 2.0 },
      { x: 8.0, y: 2.4 },
      { x: 5.0, y: 5.6 },
      { x: 7.6, y: 8.8 },
      { x: 13.0, y: 7.4 },
      { x: 15.4, y: 10.4 },
      { x: 10.6, y: 11.0 },
      { x: 6.6, y: 12.4 },
      { x: 4.4, y: 15.0 },
      { x: 8.4, y: 16.4 },
      { x: 12.6, y: 15.4 },
      { x: 15.0, y: 16.4 },
    ],
    core: { x: 15.0, y: 16.4 },
    streams: [EMBER_STREAM],
    ponds: [{ x: 3.2, y: 9.8, r: 1.2, kind: 'lava' }],
    palette: EMBER_PALETTE,
    ambient: 'ember',
    flavor: { sprinter: 1.15, armor: 1.15, support: 1.25 },
  },
];

function snap(v: number): number {
  return Math.round(v * 4) / 4;
}

function streamTracks(streams: StreamDef[]): Track[] {
  return streams.map((s) => makeTrack(s.points, 8));
}

function padIsValid(p: Vec, pads: Vec[], seed: MapSeed, track: Track, waterTracks: Track[], minSpacing = 2.55): boolean {
  if (!insideRoundedRect(p, 1.85, 1.85, 16.15, 16.15, 1.15)) return false;
  const near = closestOnTrack(track, p);
  if (near.dist < 1.5 || near.dist > 3.05) return false;
  if (near.along < 2.2 || near.along > track.total - 1.8) return false;
  for (const wt of waterTracks) {
    if (distToPolyline(p, wt.pts) < 1.15 + 0.35) return false;
  }
  for (const pond of seed.ponds) {
    if (dist(p, { x: pond.x, y: pond.y }) < pond.r + 1.25) return false;
  }
  if (dist(p, seed.core) < 2.1) return false;
  if (dist(p, seed.path[0]) < 2.3) return false;
  for (const other of pads) if (dist(p, other) < minSpacing) return false;
  return true;
}

function generatePads(seed: MapSeed, track: Track): Vec[] {
  const pads: Vec[] = [];
  const waterTracks = streamTracks(seed.streams);
  const offsets = [1.95, -1.95, 2.45, -2.45, 2.8, -2.8];
  const alongStep = 2.85;
  let flip = false;
  for (let along = 2.8; along < track.total - 2.2; along += alongStep) {
    const s = sampleTrack(track, along);
    const order = flip
      ? [1, 0, 3, 2, 5, 4]
      : [0, 1, 2, 3, 4, 5];
    let placed = false;
    for (const idx of order) {
      const off = offsets[idx];
      const cand = { x: snap(s.x + s.nx * off), y: snap(s.y + s.ny * off) };
      if (padIsValid(cand, pads, seed, track, waterTracks)) {
        pads.push(cand);
        flip = !flip;
        placed = true;
        break;
      }
    }
    if (!placed) {
      // Nudge along the path before giving up on this stretch.
      for (const shift of [-1.1, 1.1]) {
        const s2 = sampleTrack(track, Math.max(2.5, Math.min(track.total - 2, along + shift)));
        for (let k = 0; k < offsets.length; k++) {
          const off = offsets[k];
          const cand = { x: snap(s2.x + s2.nx * off), y: snap(s2.y + s2.ny * off) };
          if (padIsValid(cand, pads, seed, track, waterTracks)) {
            pads.push(cand);
            flip = !flip;
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
    }
    if (pads.length >= 16) break;
  }

  // Top up sparse maps with a spaced-out grid search so every battlefield has real choices.
  if (pads.length < 12) {
    const rand = rng(seedFromString(seed.id) ^ 0x71c3);
    const candidates: Vec[] = [];
    for (let y = 2.25; y <= 15.75; y += 0.5) {
      for (let x = 2.25; x <= 15.75; x += 0.5) {
        const cand = { x, y };
        if (padIsValid(cand, [], seed, track, waterTracks, 2.35)) candidates.push(cand);
      }
    }
    for (let round = 0; round < 40 && pads.length < 13 && candidates.length > 0; round++) {
      let best = -1;
      let bestGap = -1;
      for (let i = 0; i < candidates.length; i++) {
        let gap = 99;
        for (const pad of pads) gap = Math.min(gap, dist(pad, candidates[i]));
        gap += rand() * 0.35;
        if (gap > bestGap) {
          bestGap = gap;
          best = i;
        }
      }
      if (best < 0) break;
      const cand = candidates.splice(best, 1)[0];
      if (padIsValid(cand, pads, seed, track, waterTracks, 2.4)) {
        pads.push({ x: snap(cand.x), y: snap(cand.y) });
      }
    }
  }
  return pads.sort((a, b) => a.y - b.y || a.x - b.x);
}

function generateDecorations(seed: MapSeed, track: Track, pads: Vec[], waterTracks: Track[]): DecorationSpec[] {
  const rand = rng(seedFromString(seed.id) ^ 0x51ab3f);
  const mix = DECOR_MIX[seed.biome === 'Amber hills' ? 'autumn' : seed.id.includes('frost') ? 'frost' : seed.id.includes('ember') ? 'ember' : 'forest'];
  const out: DecorationSpec[] = [];
  let attempts = 0;
  while (out.length < 66 && attempts < 6000) {
    attempts++;
    const p = { x: 1.25 + rand() * 15.5, y: 1.25 + rand() * 15.5 };
    if (!insideRoundedRect(p, 1.35, 1.35, 16.65, 16.65, 1.05)) continue;
    if (closestOnTrack(track, p).dist < 1.5) continue;
    let bad = false;
    for (const wt of waterTracks) {
      if (distToPolyline(p, wt.pts) < 1.05) bad = true;
    }
    for (const pond of seed.ponds) {
      if (dist(p, { x: pond.x, y: pond.y }) < pond.r + 0.75) bad = true;
    }
    for (const pad of pads) {
      if (dist(p, pad) < 1.8) bad = true;
    }
    if (dist(p, seed.core) < 3.3) bad = true;
    if (dist(p, seed.path[0]) < 2.2) bad = true;
    if (bad) continue;
    const type = mix[Math.floor(rand() * mix.length)];
    out.push({
      x: p.x,
      y: p.y,
      type,
      scale: 0.82 + rand() * 0.42,
      variant: Math.floor(rand() * 5),
      flip: rand() < 0.5,
    });
  }
  out.sort((a, b) => a.x + a.y - (b.x + b.y));
  return out;
}

export const MAPS: MapDef[] = MAP_SEEDS.map((seed) => {
  const track = makeTrack(seed.path, 16);
  const pads = generatePads(seed, track);
  const waterTracks = streamTracks(seed.streams);
  return {
    ...seed,
    track,
    pads,
    waves: buildWaves(seed.flavor),
    bounds: { ...BOUNDS },
    seed: seedFromString(seed.id),
    decorations: generateDecorations(seed, track, pads, waterTracks),
  };
});

export function getMap(id: string): MapDef {
  return MAPS.find((m) => m.id === id) ?? MAPS[0];
}

export const MAP_ORDER = MAPS.map((m) => m.id);

export function mapStars(coreHealth: number): number {
  if (coreHealth >= GAME.starThresholds[1]) return 3;
  if (coreHealth >= GAME.starThresholds[0]) return 2;
  return 1;
}
