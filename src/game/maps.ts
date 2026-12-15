// Four hand-authored battlefields. Layouts, palettes and decor differ per map.
// The playfield is 25x25 tiles: roughly twice the ground of the original boards.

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

/** Outer edge of the island. Everything else is derived from this. */
const BOUNDS = { x0: 0.7, y0: 0.7, x1: 25.3, y1: 25.3 };

/** Rectangle pads must stay inside (one tile of shoreline margin). */
const PAD_RECT = {
  x0: BOUNDS.x0 + 1.15,
  y0: BOUNDS.y0 + 1.15,
  x1: BOUNDS.x1 - 1.15,
  y1: BOUNDS.y1 - 1.15,
};

/** Rectangle decorations must stay inside. */
const DECOR_RECT = {
  x0: BOUNDS.x0 + 0.65,
  y0: BOUNDS.y0 + 0.65,
  x1: BOUNDS.x1 - 0.65,
  y1: BOUNDS.y1 - 0.65,
};

const PAD_TARGET = 30;
const PAD_CAP = 34;
const PAD_MIN_SPACING = 2.5;
const DECOR_TARGET = 172;

const FOREST_STREAM: StreamDef = {
  points: [
    { x: 25.6, y: 0.4 },
    { x: 23.9, y: 4.2 },
    { x: 24.9, y: 8.4 },
    { x: 23.5, y: 12.6 },
    { x: 24.9, y: 16.8 },
    { x: 23.4, y: 21.0 },
    { x: 25.2, y: 25.6 },
  ],
  width: 0.85,
  kind: 'water',
};

const AUTUMN_STREAM: StreamDef = {
  points: [
    { x: 0.4, y: 18.2 },
    { x: 2.7, y: 21.0 },
    { x: 2.0, y: 25.2 },
  ],
  width: 0.62,
  kind: 'water',
};

const FROST_STREAM: StreamDef = {
  points: [
    { x: 0.6, y: 18.6 },
    { x: 2.7, y: 21.4 },
    { x: 1.9, y: 25.4 },
  ],
  width: 0.6,
  kind: 'ice',
};

const FROST_STREAM_HIGH: StreamDef = {
  points: [
    { x: 22.4, y: 0.4 },
    { x: 23.6, y: 3.0 },
    { x: 22.8, y: 5.6 },
  ],
  width: 0.55,
  kind: 'ice',
};

const EMBER_STREAM: StreamDef = {
  points: [
          { x: 0.4, y: 8.0 },
      { x: 1.6, y: 10.8 },
      { x: 1.2, y: 14.4 },
      { x: 0.7, y: 17.4 },
  ],
  width: 0.7,
  kind: 'lava',
};

// Palettes: the road must stay clearly lighter and warmer than the ground,
// with a dark rim, so the route reads at a glance even when zoomed out.

const FOREST_PALETTE: Record<string, string> = {
  skyTop: '#071411',
  skyBottom: '#143126',
  bgGlow: '#2f6b45',
  grassA: '#5f8c35',
  grassB: '#547d2e',
  grassC: '#6b9a3c',
  grassSpeck: '#84b850',
  grassEdge: '#3f6120',
  pathFill: '#d7b487',
  pathFill2: '#caa576',
  pathEdge: '#6a4a2b',
  pathLight: '#eddaae',
  pathPebble: '#a98b60',
  pathMark: '#e7cfa6',
  cliffTop: '#51702f',
  cliffMid: '#6b5535',
  cliffBottom: '#3b2f21',
  cliffDeep: '#221b14',
  stoneA: '#a7a89a',
  stoneB: '#7f8275',
  stoneRim: '#5c6156',
  stoneLight: '#c7c8b8',
  water: '#4d9bb0',
  waterDeep: '#2c6f86',
  waterLight: '#8fd6df',
  foam: '#d9f7f5',
  trunk: '#6b4a2d',
  leafA: '#35702a',
  leafB: '#4f9236',
  leafC: '#255221',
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
  grassA: '#9c7635',
  grassB: '#8a652b',
  grassC: '#b0893f',
  grassSpeck: '#c9a355',
  grassEdge: '#68481f',
  pathFill: '#ddd2bd',
  pathFill2: '#cbbda6',
  pathEdge: '#544738',
  pathLight: '#f3ebda',
  pathPebble: '#a5977f',
  pathMark: '#e8dfcc',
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
  grassA: '#c2d5e4',
  grassB: '#b2c8da',
  grassC: '#d3e2ef',
  grassSpeck: '#ffffff',
  grassEdge: '#8ca7bd',
  pathFill: '#f0f8ff',
  pathFill2: '#dfeefa',
  pathEdge: '#6c889c',
  pathLight: '#ffffff',
  pathPebble: '#b6cbd9',
  pathMark: '#f7fcff',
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
  grassA: '#4c3730',
  grassB: '#3f2c26',
  grassC: '#5a423a',
  grassSpeck: '#6e4f43',
  grassEdge: '#2c1e1a',
  pathFill: '#9a7d68',
  pathFill2: '#856a58',
  pathEdge: '#231714',
  pathLight: '#bda08a',
  pathPebble: '#6b5145',
  pathMark: '#c9ab93',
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
    blurb: 'Old roots and older magic. The rift split open beneath the mossy eaves and the wood leaned in to watch.',
    difficulty: 1,
    hpMod: 1.2,
    rewardMod: 1,
    path: [
      { x: 0.2, y: 3.4 },
      { x: 3.2, y: 3.6 },
      { x: 6.2, y: 3.5 },
      { x: 9.6, y: 3.8 },
      { x: 11.2, y: 5.2 },
      { x: 10.2, y: 6.6 },
      { x: 7.0, y: 6.4 },
      { x: 4.0, y: 6.8 },
      { x: 2.6, y: 8.4 },
      { x: 3.4, y: 9.8 },
      { x: 6.4, y: 9.4 },
      { x: 9.8, y: 9.4 },
      { x: 12.2, y: 8.8 },
      { x: 14.6, y: 8.0 },
      { x: 17.2, y: 8.2 },
      { x: 19.6, y: 9.0 },
      { x: 21.0, y: 10.6 },
      { x: 19.8, y: 12.2 },
      { x: 17.2, y: 11.4 },
      { x: 14.4, y: 11.2 },
      { x: 12.0, y: 12.2 },
      { x: 10.0, y: 14.4 },
      { x: 7.6, y: 16.4 },
      { x: 5.6, y: 18.8 },
      { x: 6.0, y: 21.2 },
      { x: 8.6, y: 22.2 },
      { x: 11.4, y: 21.6 },
      { x: 14.0, y: 20.8 },
      { x: 16.8, y: 21.6 },
      { x: 19.4, y: 21.2 },
      { x: 21.0, y: 19.8 },
    ],
    core: { x: 21.0, y: 19.8 },
    streams: [FOREST_STREAM],
    ponds: [{ x: 22.2, y: 4.4, r: 1.3, kind: 'water' }],
    palette: FOREST_PALETTE,
    ambient: 'pollen',
    flavor: { sprinter: 1, armor: 1, support: 1 },
  },
  {
    id: 'autumn-valley',
    name: 'Autumn Valley',
    biome: 'Amber hills',
    blurb: 'Terraced fields and a long trade road through golden groves. Fast shades love the open lanes.',
    difficulty: 2,
    hpMod: 1.34,
    rewardMod: 1.04,
    path: [
      { x: 2.0, y: 0.4 },
      { x: 2.2, y: 2.8 },
      { x: 4.4, y: 4.0 },
      { x: 7.4, y: 3.4 },
      { x: 10.2, y: 4.4 },
      { x: 12.4, y: 3.6 },
      { x: 14.6, y: 4.6 },
      { x: 15.2, y: 7.2 },
      { x: 13.0, y: 8.2 },
      { x: 10.0, y: 7.4 },
      { x: 7.4, y: 7.6 },
      { x: 5.2, y: 10.0 },
      { x: 4.4, y: 12.8 },
      { x: 6.8, y: 14.2 },
      { x: 9.8, y: 13.4 },
      { x: 12.4, y: 14.4 },
      { x: 15.0, y: 12.8 },
      { x: 17.6, y: 12.2 },
      { x: 20.2, y: 13.2 },
      { x: 21.0, y: 15.6 },
      { x: 19.4, y: 17.6 },
      { x: 16.6, y: 18.0 },
      { x: 13.8, y: 17.2 },
      { x: 11.2, y: 18.4 },
      { x: 11.6, y: 21.2 },
      { x: 14.4, y: 22.4 },
      { x: 17.8, y: 22.0 },
      { x: 21.2, y: 22.4 },
    ],
    core: { x: 21.2, y: 22.4 },
    streams: [AUTUMN_STREAM],
    ponds: [
      { x: 2.2, y: 7.2, r: 1.15, kind: 'water' },
      { x: 22.8, y: 19.4, r: 1.0, kind: 'water' },
    ],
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
    hpMod: 1.46,
    rewardMod: 1.1,
    path: [
      { x: 0.4, y: 2.6 },
      { x: 3.6, y: 2.8 },
      { x: 7.0, y: 2.4 },
      { x: 10.4, y: 3.0 },
      { x: 14.0, y: 2.6 },
      { x: 17.4, y: 3.6 },
      { x: 18.6, y: 5.6 },
      { x: 16.4, y: 6.8 },
      { x: 13.2, y: 5.8 },
      { x: 10.0, y: 5.6 },
      { x: 6.8, y: 6.2 },
      { x: 4.0, y: 8.2 },
      { x: 2.8, y: 10.8 },
      { x: 4.6, y: 12.8 },
      { x: 7.8, y: 12.2 },
      { x: 11.0, y: 12.8 },
      { x: 14.2, y: 12.0 },
      { x: 17.4, y: 12.8 },
      { x: 20.2, y: 14.0 },
      { x: 21.4, y: 16.6 },
      { x: 19.8, y: 19.0 },
      { x: 16.8, y: 19.6 },
      { x: 13.8, y: 18.6 },
      { x: 11.0, y: 19.6 },
      { x: 10.4, y: 22.4 },
      { x: 13.4, y: 23.4 },
      { x: 17.0, y: 23.0 },
    ],
    core: { x: 17.0, y: 23.0 },
    streams: [FROST_STREAM, FROST_STREAM_HIGH],
    ponds: [
      { x: 12.6, y: 9.6, r: 1.15, kind: 'ice' },
      { x: 6.0, y: 20.6, r: 1.0, kind: 'ice' },
    ],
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
    hpMod: 1.62,
    rewardMod: 1.16,
    path: [
      { x: 24.8, y: 2.2 },
      { x: 21.6, y: 2.4 },
      { x: 18.8, y: 3.2 },
      { x: 17.6, y: 5.6 },
      { x: 19.4, y: 7.6 },
      { x: 22.2, y: 7.8 },
      { x: 23.6, y: 10.0 },
      { x: 21.4, y: 11.0 },
      { x: 18.8, y: 10.9 },
      { x: 16.2, y: 11.2 },
      { x: 13.6, y: 10.6 },
      { x: 11.0, y: 11.2 },
      { x: 8.4, y: 10.8 },
      { x: 5.8, y: 10.4 },
      { x: 4.2, y: 11.6 },
      { x: 4.4, y: 13.4 },
      { x: 6.4, y: 14.4 },
      { x: 9.2, y: 13.8 },
      { x: 11.6, y: 14.2 },
      { x: 13.8, y: 15.2 },
      { x: 14.6, y: 17.6 },
      { x: 13.0, y: 19.6 },
      { x: 10.4, y: 19.2 },
      { x: 7.8, y: 20.0 },
      { x: 5.4, y: 19.6 },
      { x: 3.4, y: 21.0 },
      { x: 3.0, y: 22.6 },
    ],
    core: { x: 3.0, y: 22.6 },
    streams: [EMBER_STREAM],
    ponds: [
      { x: 3.4, y: 6.2, r: 1.15, kind: 'lava' },
      { x: 22.6, y: 17.4, r: 1.1, kind: 'lava' },
    ],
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

function padIsValid(p: Vec, pads: Vec[], seed: MapSeed, track: Track, waterTracks: Track[], minSpacing = PAD_MIN_SPACING): boolean {
  if (!insideRoundedRect(p, PAD_RECT.x0, PAD_RECT.y0, PAD_RECT.x1, PAD_RECT.y1, 1.15)) return false;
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
  const offsets = [2.05, -2.05, 2.6, -2.6, 3.0, -3.0, 1.8, -1.8];
  const alongStep = 2.35;
  let flip = false;
  for (let along = 2.8; along < track.total - 2.2; along += alongStep) {
    const s = sampleTrack(track, along);
    const order = flip ? [1, 0, 3, 2, 5, 4, 7, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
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
    if (pads.length >= PAD_CAP) break;
  }

  // Top up with a spaced-out grid search so every battlefield has real choices.
  if (pads.length < PAD_TARGET) {
    const rand = rng(seedFromString(seed.id) ^ 0x71c3);
    const candidates: Vec[] = [];
    for (let y = PAD_RECT.y0 + 0.4; y <= PAD_RECT.y1 - 0.4; y += 0.5) {
      for (let x = PAD_RECT.x0 + 0.4; x <= PAD_RECT.x1 - 0.4; x += 0.5) {
        const cand = { x, y };
        if (padIsValid(cand, [], seed, track, waterTracks, PAD_MIN_SPACING)) candidates.push(cand);
      }
    }
    for (let round = 0; round < 120 && pads.length < PAD_TARGET && candidates.length > 0; round++) {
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
      if (padIsValid(cand, pads, seed, track, waterTracks, PAD_MIN_SPACING)) {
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
  while (out.length < DECOR_TARGET && attempts < 26000) {
    attempts++;
    const p = {
      x: DECOR_RECT.x0 + rand() * (DECOR_RECT.x1 - DECOR_RECT.x0),
      y: DECOR_RECT.y0 + rand() * (DECOR_RECT.y1 - DECOR_RECT.y0),
    };
    if (!insideRoundedRect(p, DECOR_RECT.x0, DECOR_RECT.y0, DECOR_RECT.x1, DECOR_RECT.y1, 1.05)) continue;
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
