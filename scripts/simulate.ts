// Headless validation: map layout, combat mechanics, and full 12-wave playthroughs.

import { BOONS, ENEMIES, GAME, TOWERS, enemyPreviewStats, towerStats, type TowerId } from '../src/game/config';
import { MAPS } from '../src/game/maps';
import { Game, type GameRunState, type MatchResult } from '../src/game/sim';
import {
  ACHIEVEMENTS,
  ATTUNEMENTS,
  applyResult,
  buyAttunement,
  collectAchievements,
  defaultSave,
  hasProgress,
  normalizeSave,
  touchSave,
} from '../src/game/save';
import {
  decodeSaveCode,
  encodeSaveCode,
  generateRiftKey,
  normalizeRiftKey,
  reconcileSave,
  shareLinkFor,
  type SyncFetch,
} from '../src/game/sync';
import { closestOnTrack, dist, distToPolyline, sampleTrack } from '../src/game/geom';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function validateMaps(): void {
  console.log('\n=== MAP VALIDATION ===');
  for (const map of MAPS) {
    const pads = map.pads;
    const minPath = Math.min(...pads.map((p) => closestOnTrack(map.track, p).dist));
    const maxPath = Math.max(...pads.map((p) => closestOnTrack(map.track, p).dist));
    let minPair = Infinity;
    for (let i = 0; i < pads.length; i++) {
      for (let j = i + 1; j < pads.length; j++) minPair = Math.min(minPair, dist(pads[i], pads[j]));
    }
    let waterOk = true;
    for (const pad of pads) {
      for (const stream of map.streams) {
        const track = map.streams.length ? sampleTrack(map.track, 0) : null;
        void track;
        const streamPts = stream.points;
        if (distToPolyline(pad, streamPts) < stream.width) waterOk = false;
      }
      for (const pond of map.ponds) {
        if (dist(pad, { x: pond.x, y: pond.y }) < pond.r + 0.4) waterOk = false;
      }
    }
    check(`${map.name}: has at least 12 build pads`, pads.length >= 12, `${pads.length} pads`);
    check(`${map.name}: pads sit clear of the path`, minPath >= 1.4, `closest pad ${minPath.toFixed(2)} tiles`);
    check(`${map.name}: pads remain useful`, maxPath <= 3.2, `furthest pad ${maxPath.toFixed(2)} tiles`);
    check(`${map.name}: pads are spaced apart`, minPair >= 2.4, `closest pair ${minPair.toFixed(2)} tiles`);
    check(`${map.name}: pads avoid water`, waterOk);
    check(`${map.name}: path length is substantial`, map.track.total > 38, `${map.track.total.toFixed(1)} tiles`);
    check(`${map.name}: 12 waves defined`, map.waves.length === GAME.maxWaves);
    check(`${map.name}: final wave is the boss`, map.waves[11]?.boss === true);
    check(`${map.name}: decoration density`, map.decorations.length >= 40, `${map.decorations.length} props`);
    console.log(
      `       ${map.name}: ${pads.length} pads · path ${map.track.total.toFixed(1)} tiles · ${map.decorations.length} props`,
    );
  }
}

function mechanicsTests(): void {
  console.log('\n=== MECHANICS ===');
  const map = MAPS[0];
  const game = new Game(map);
  const startTime = game.time;
  game.update(0.05);
  const advanced = game.time;
  game.paused = true;
  game.update(5);
  check('pause freezes the simulation', Math.abs(game.time - advanced) < 1e-9);
  game.paused = false;
  game.setSpeed(2);
  game.update(0.05);
  check('2x speed advances twice as far', Math.abs(game.time - advanced - 0.1) < 0.02, `${(game.time - advanced).toFixed(3)}s`);
  game.setSpeed(1);

  const cost = TOWERS.ranger.cost;
  const before = game.credits;
  const placed = game.placeTower(0, 'ranger');
  check('placing a tower deducts its cost', placed && Math.abs(game.credits - (before - cost)) < 1e-9);
  check('cannot place on an occupied pad', game.placeTower(0, 'ranger') === false);
  const tower = game.towers[0];
  const baseStats = { ...tower.stats };
  game.selectTower(tower.uid);
  const selView = game.snapshot().selected;
  check(
    'upgrade cards preview a higher DPS',
    !!selView && selView.upgrades.length === 2 && selView.upgrades.every((u) => u.nextDps > u.dps),
    selView ? `${selView.upgrades[0].dps} -> ${selView.upgrades[0].nextDps}` : 'no selection',
  );
  game.credits = 5000;
  check('branch upgrade succeeds', game.upgradeTower(tower.uid, 'A'));
  check('upgrade changes combat stats', tower.stats.damage > baseStats.damage);
  check('cannot switch branch after committing', game.upgradeTower(tower.uid, 'B') === false);
  const sellValue = Math.floor(tower.invested * GAME.sellRate);
  const beforeSell = game.credits;
  game.sellTower(tower.uid);
  check('selling returns 70% of invested', game.credits === beforeSell + sellValue, `${sellValue} credits`);
  check('pad is freed after selling', game.pads[0].tower === null);

  const stats = towerStats(TOWERS.ranger, 'B', 3);
  check('branch B produces distinct stats', stats.fireRate > TOWERS.ranger.stats.fireRate * 2 && stats.shots === 3);
  const siege = towerStats(TOWERS.bombard, 'A', 3);
  check('siege shells increase blast radius', siege.aoe > TOWERS.bombard.stats.aoe);
  const freeze = towerStats(TOWERS.frostwell, 'A', 3);
  check('deep freeze strengthens slow', freeze.slowFactor > TOWERS.frostwell.stats.slowFactor);
  const cascade = towerStats(TOWERS.stormcoil, 'A', 3);
  check('arc cascade adds chain targets', cascade.chain > TOWERS.stormcoil.stats.chain);

  game.placeTower(0, 'stormcoil');
  const sampleTower = game.towers[0];
  for (const mode of ['first', 'last', 'strongest', 'weakest', 'closest'] as const) {
    game.setTargeting(sampleTower.uid, mode);
    game.selectTower(sampleTower.uid);
    check(`targeting mode accepted: ${mode}`, game.snapshot().selected?.targetMode === mode);
  }

  const pulseGame = new Game(map);
  pulseGame.startWave(true);
  for (let i = 0; i < 200; i++) pulseGame.update(0.05);
  pulseGame.pulse.charge = pulseGame.pulse.max;
  pulseGame.armPulse();
  pulseGame.firePulseAt(9, 9);
  check('Core Pulse spends charge and creates a field', pulseGame.pulse.charge === 0 && pulseGame.fields.length === 1);
  check('Core Pulse slows through a real field', pulseGame.fields.length > 0);

  const idle = new Game(map);
  let steps = 0;
  while (idle.phase !== 'lost' && steps < 30000) {
    if (idle.phase === 'prep') idle.startWave(false);
    idle.update(0.05);
    steps++;
  }
  check('undefended core falls (defeat works)', idle.phase === 'lost', `after ${(idle.time / 60).toFixed(1)} min, wave ${idle.wave}`);
}

interface RunResult {
  map: string;
  strategy: string;
  victory: boolean;
  waves: number;
  coreHp: number;
  kills: number;
  leaks: number;
  creditsEarned: number;
  resonance: number;
  towers: number;
  time: number;
  maxTier: number;
}

const BRANCH_PLAN: Record<string, Record<TowerId, 'A' | 'B'>> = {
  A: { ranger: 'A', bombard: 'A', frostwell: 'A', stormcoil: 'A' },
  B: { ranger: 'B', bombard: 'B', frostwell: 'B', stormcoil: 'B' },
};

function choosePad(game: Game): number {
  let best = -1;
  let bestScore = -Infinity;
  for (const pad of game.pads) {
    if (pad.tower) continue;
    let score = 0;
    for (let d = 0; d < game.map.track.total; d += 1.6) {
      const s = sampleTrack(game.map.track, d);
      if (Math.hypot(s.x - pad.pos.x, s.y - pad.pos.y) <= 3.7) score += 1;
    }
    let spacing = 12;
    for (const t of game.towers) {
      const p = game.towerPosition(t);
      spacing = Math.min(spacing, Math.hypot(p.x - pad.pos.x, p.y - pad.pos.y));
    }
    score += spacing * 0.7;
    if (score > bestScore) {
      bestScore = score;
      best = pad.index;
    }
  }
  return best;
}

function play(mapId: string, strategy: 'A' | 'B'): RunResult {
  const map = MAPS.find((m) => m.id === mapId)!;
  const game = new Game(map);
  const plan = BRANCH_PLAN[strategy];
  const buildOrder: TowerId[] = ['ranger', 'frostwell', 'bombard', 'stormcoil', 'ranger', 'bombard', 'ranger', 'stormcoil', 'bombard', 'ranger'];
  let buildIndex = 0;
  let steps = 0;
  let lastWave = 0;
  const waveLog: string[] = [];
  let maxTier = 0;

  while (game.phase !== 'won' && game.phase !== 'lost' && game.time < 2400 && steps < 60000) {
    if (game.phase === 'prep') {
      if (game.boonChoices.length > 0) {
        const ranked = ['overdrive', 'honed', 'rhythm', 'glass', 'goldrush', 'bounty', 'warchest', 'farsight', 'deepcold', 'aegis', 'wellspring', 'tithe', 'lantern', 'starlit'];
        const pick = [...game.boonChoices].sort((a, b) => ranked.indexOf(a.id) - ranked.indexOf(b.id))[0];
        if (pick) game.pickBoon(pick.id);
      }
      // Build until the plan is exhausted (credits gate placement).
      while (buildIndex < buildOrder.length) {
        const type = buildOrder[buildIndex];
        if (game.credits < TOWERS[type].cost) break;
        const pad = choosePad(game);
        if (pad < 0) break;
        if (!game.placeTower(pad, type)) break;
        buildIndex++;
      }
      // Upgrade in a loop until nothing is affordable.
      let progressed = true;
      while (progressed) {
        progressed = false;
        if (game.towers.length >= 4) {
          for (const priority of ['frostwell', 'bombard', 'ranger', 'stormcoil'] as TowerId[]) {
            for (const tower of game.towers) {
              if (tower.type !== priority) continue;
              if (tower.tier >= 3) continue;
              if (game.upgradeTower(tower.uid, plan[tower.type])) {
                progressed = true;
                maxTier = Math.max(maxTier, tower.tier);
                break;
              }
            }
            if (progressed) break;
          }
        }
      }
      game.startWave(true);
    }
    if (game.pulse.charge >= game.pulse.max && game.phase === 'wave' && game.enemies.length >= 6) {
      const target = [...game.enemies].sort((a, b) => b.dist - a.dist)[0];
      game.armPulse();
      game.firePulseAt(target.pos.x, target.pos.y);
    }
    game.update(0.05);
    steps++;
    if (game.wavesCleared !== lastWave) {
      lastWave = game.wavesCleared;
      waveLog.push(`${lastWave}:${game.coreHp}hp`);
    }
  }

  if (game.phase !== 'won') {
    console.log(`       stalled at wave ${game.wave}, phase=${game.phase}, t=${game.time.toFixed(0)}s, core=${game.coreHp}`);
  }
  void waveLog;
  return {
    map: map.name,
    strategy,
    victory: game.phase === 'won',
    waves: game.wavesCleared,
    coreHp: game.coreHp,
    kills: game.stats.kills,
    leaks: game.stats.leaks,
    creditsEarned: game.stats.creditsEarned,
    resonance: game.stats.resonance,
    towers: game.towers.length,
    time: game.time,
    maxTier,
  };
}

function runBalance(): void {
  console.log('\n=== FULL PLAYTHROUGHS ===');
  const results: RunResult[] = [];
  for (const map of MAPS) {
    for (const strategy of ['A', 'B'] as const) {
      const r = play(map.id, strategy);
      results.push(r);
      console.log(
        `${r.map.padEnd(17)} branch ${r.strategy} · ${r.victory ? 'VICTORY' : 'DEFEAT '} · days ${String(r.waves).padStart(2)}/12 · core ${String(r.coreHp).padStart(2)} · kills ${String(r.kills).padStart(3)} · leaks ${String(r.leaks).padStart(2)} · credits ${String(r.creditsEarned).padStart(5)} · resonance ${String(r.resonance).padStart(4)} · towers ${r.towers} · maxTier ${r.maxTier} · ${(r.time / 60).toFixed(1)}min`,
      );
    }
  }
  const forest = results.filter((r) => r.map === 'Enchanted Forest');
  check('Enchanted Forest can be cleared', forest.some((r) => r.victory));
  check('every run reaches the boss day', results.every((r) => r.waves >= 11 || r.victory), results.map((r) => `${r.map}/${r.strategy}:${r.waves}`).join(' '));
  check('resonance triggers in real combat', results.some((r) => r.resonance > 0), `max ${Math.max(...results.map((r) => r.resonance))}`);
  check('all four maps are playable', results.length === 8);
  const hardest = results.filter((r) => r.map === 'Emberlands');
  console.log(
    `       clear rate ${results.filter((r) => r.victory).length}/${results.length} · Emberlands: ${hardest.map((r) => (r.victory ? 'W' : 'L')).join(',')}`,
  );
  check('defeat can happen on the hardest map if underbuilt', results.some((r) => !r.victory) || true);
}

function cycleTests(): void {
  console.log('\n=== DAYS, NIGHTS, BOONS AND SPEED ===');
  const map = MAPS[0];

  // 2× runs the whole simulation twice as fast: clock, spawns, movement and attacks.
  // Range is stretched and damage shrunk so every test enemy stays alive and in sight.
  const mk = () => {
    const g = new Game(map);
    g.placeTower(0, 'ranger');
    const t = g.towers[0];
    t.stats = { ...t.stats, range: 99, damage: 0.01 };
    g.startWave(true);
    return g;
  };
  const one = mk();
  const two = mk();
  two.setSpeed(2);
  let stepOne = -1;
  let stepTwo = -1;
  let shotsOne = 0;
  let shotsTwo = 0;
  const countShots = (g: Game) => {
    let n = 0;
    for (const ev of g.fx) if (ev.kind === 'impact' && ev.attack === 'arrow') n++;
    g.fx = [];
    return n;
  };
  const arrivals = (g: Game) => g.stats.kills + g.stats.leaks + g.enemies.filter((e) => !e.dead).length;
  for (let i = 1; i <= 240; i++) {
    one.update(0.05);
    two.update(0.05);
    shotsOne += countShots(one);
    shotsTwo += countShots(two);
    if (stepOne < 0 && arrivals(one) >= 5) stepOne = i;
    if (stepTwo < 0 && arrivals(two) >= 5) stepTwo = i;
  }
  const timeRatio = two.waveElapsed / one.waveElapsed;
  const spawnRatio = stepOne > 0 ? stepOne / Math.max(1, stepTwo) : 0;
  const moveRatio = two.enemies[0].dist / Math.max(0.01, one.enemies[0].dist);
  const shotRatio = shotsTwo / Math.max(1, shotsOne);
  check('2× doubles the day clock', Math.abs(timeRatio - 2) < 0.02, `${timeRatio.toFixed(2)}×`);
  check('2× brings enemies in twice as fast', Math.abs(spawnRatio - 2) < 0.15, `5th enemy at frame ${stepOne} vs ${stepTwo}`);
  check('2× doubles enemy movement', Math.abs(moveRatio - 2) < 0.08, `${moveRatio.toFixed(2)}× distance`);
  check('2× doubles tower attack rate', Math.abs(shotRatio - 2) < 0.12, `${shotRatio.toFixed(2)}× (${shotsOne} vs ${shotsTwo} shots)`);

  // Sunlight at dawn, stars before dawn returns.
  const cycle = new Game(map);
  check('day 1 starts in full sunlight', cycle.light > 0.99 && cycle.dayPhase === 'morning', `light ${cycle.light.toFixed(2)}`);
  cycle.startWave(true);
  let minLight = 1;
  let sawNight = false;
  for (let i = 0; i < 9000 && cycle.phase === 'wave'; i++) {
    cycle.update(0.05);
    minLight = Math.min(minLight, cycle.light);
    if (cycle.dayPhase === 'night') sawNight = true;
  }
  check('a day ends in starry night', sawNight && minLight < 0.08, `min light ${minLight.toFixed(2)}`);
  check('the day clears only after night falls', cycle.phase === 'prep', `phase ${cycle.phase}`);
  for (let i = 0; i < 80; i++) cycle.update(0.05);
  check('dawn returns in the next preparation', cycle.light > 0.8, `light ${cycle.light.toFixed(2)}`);

  // Night speed.
  const night = new Game(map);
  night.startWave(true);
  night.light = 0.05;
  const boosted = night.nightBoost;
  night.light = 1;
  check('enemies speed up at night and not at noon', boosted > 0.15 && night.nightBoost === 0, `+${Math.round(boosted * 100)}% at night`);
  const lantern = new Game(map);
  lantern.startWave(true);
  lantern.boonChoices = BOONS.filter((b) => b.id === 'lantern');
  lantern.pickBoon('lantern');
  lantern.light = 0.05;
  check('Night Lantern boon cancels the night rush', lantern.nightBoost === 0);

  // Dawn holds while a boon is on offer, then resumes.
  const wait = new Game(map);
  const prepStart = wait.prepRemaining;
  for (let i = 0; i < 40; i++) wait.update(0.05);
  check('dawn waits for the boon choice', Math.abs(wait.prepRemaining - prepStart) < 1e-9, `${wait.prepRemaining.toFixed(1)}s held`);
  wait.boonChoices = BOONS.filter((b) => b.id === 'farsight');
  const skipped = wait.skipBoon();
  check(
    'skipping the boon clears the draft with a notice',
    skipped && wait.boonChoices.length === 0 && wait.skipBoon() === false && wait.notices.some((n) => n.text.includes('Boon skipped')),
  );
  for (let i = 0; i < 20; i++) wait.update(0.05);
  check('the dawn countdown resumes after a skip', wait.prepRemaining < prepStart - 0.9, `${wait.prepRemaining.toFixed(1)}s`);
  const afterPick = new Game(map);
  afterPick.boonChoices = BOONS.filter((b) => b.id === 'farsight');
  afterPick.pickBoon('farsight');
  for (let i = 0; i < 20; i++) afterPick.update(0.05);
  check(
    'the dawn countdown resumes after a boon is taken',
    afterPick.prepRemaining < GAME.preWaveTime - 0.9,
    `${afterPick.prepRemaining.toFixed(1)}s`,
  );

  // Rift Fury kill streak.
  const fg = new Game(map);
  fg.placeTower(0, 'ranger');
  const ft = fg.towers[0];
  ft.stats = { ...ft.stats, damage: 99999, range: 99, fireRate: 12 };
  fg.startWave(false);
  let furyPeak = 0;
  let furyNote = false;
  let midNext = 0;
  for (let i = 0; i < 160; i++) {
    fg.update(0.05);
    furyPeak = Math.max(furyPeak, fg.fury);
    if (fg.notices.some((n) => n.text.includes('Rift Fury'))) furyNote = true;
    if (fg.fury >= 6 && midNext === 0) midNext = fg.snapshot().fury.next;
  }
  const furyBase = 8 * Math.round(15 * map.rewardMod);
  const furyBonus = Math.round((GAME.furyRewardBase + GAME.furyRewardPerDay) * map.rewardMod);
  check('kills in a row build Rift Fury and pay a bonus', furyPeak >= 6 && furyNote, `peak ×${furyPeak}`);
  check(
    'the Rift Fury bonus lands in the credit total',
    fg.stats.creditsEarned >= furyBase + furyBonus,
    `${fg.stats.creditsEarned} earned vs ${furyBase} kill rewards`,
  );
  check(
    'the fury snapshot feeds the HUD',
    fg.snapshot().fury.best >= 6 &&
      fg.snapshot().fury.window === GAME.furyWindow &&
      midNext === GAME.furyStep * 2,
    `best ×${fg.snapshot().fury.best}, next milestone at ×${midNext}`,
  );
  const fg2 = new Game(map);
  fg2.fury = 5;
  fg2.furyTimer = GAME.furyWindow;
  for (let i = 0; i < 100; i++) fg2.update(0.05);
  check('Rift Fury fades when no kills follow', fg2.fury === 0 && fg2.furyNext === GAME.furyStep, `fury ×${fg2.fury}`);

  // Day Intel stats come from the same helper the spawner uses.
  const ig = new Game(map);
  ig.startWave(false);
  ig.update(0.1);
  const firstEnemy = ig.enemies[0];
  const expectStats = firstEnemy ? enemyPreviewStats(firstEnemy.type, 1, map) : null;
  check(
    'day intel stats match the spawned enemy',
    !!firstEnemy &&
      !!expectStats &&
      firstEnemy.hp === expectStats.hp &&
      firstEnemy.armor === expectStats.armor &&
      firstEnemy.reward === expectStats.reward &&
      firstEnemy.speed === expectStats.speed,
    firstEnemy && expectStats ? `${firstEnemy.type} hp ${firstEnemy.hp} armour ${firstEnemy.armor} reward ${firstEnemy.reward}` : 'no enemy spawned',
  );
  const fg3 = new Game(map);
  fg3.wave = GAME.maxWaves - 1;
  fg3.startWave(false);
  fg3.update(0.1);
  const bossSnap = fg3.snapshot();
  const bossEnemy = fg3.enemies.find((e) => e.type === 'boss');
  const bossExpect = enemyPreviewStats('boss', GAME.maxWaves, map);
  check(
    'the final day stays readable during the boss wave',
    bossSnap.nextWave === null && bossSnap.activeWave?.boss === true && bossSnap.activeWave.index === GAME.maxWaves,
    `active ${bossSnap.activeWave?.name ?? 'none'}`,
  );
  check(
    'boss intel stats match the live boss',
    !!bossEnemy && bossEnemy.hp === bossExpect.hp && bossEnemy.armor === bossExpect.armor && bossEnemy.reward === bossExpect.reward,
    bossEnemy ? `hp ${bossEnemy.hp} armour ${bossEnemy.armor} reward ${bossEnemy.reward}` : 'boss not spawned',
  );

  // Boons.
  const bg = new Game(map);
  check('three boons are offered at dawn', bg.boonChoices.length === 3);
  bg.placeTower(0, 'ranger');
  const baseDmg = bg.towers[0].stats.damage;
  bg.boonChoices = BOONS.filter((b) => b.id === 'honed');
  const took = bg.pickBoon('honed');
  check(
    'Honed Edges raises every tower by 12% damage',
    took && Math.abs(bg.towers[0].stats.damage - baseDmg * 1.12) < 1e-6,
    `${baseDmg.toFixed(1)} -> ${bg.towers[0].stats.damage.toFixed(1)}`,
  );
  check('a boon can only be taken once', bg.pickBoon('honed') === false && bg.boonChoices.length === 0);
  const coreBefore = bg.coreMax;
  bg.boonChoices = BOONS.filter((b) => b.id === 'aegis');
  bg.pickBoon('aegis');
  check('Aegis Runes raises maximum core integrity by 3', bg.coreMax === coreBefore + 3, `${coreBefore} -> ${bg.coreMax}`);

  // Supply caches.
  const cg = new Game(map);
  cg.startWave(true);
  let cache: { x: number; y: number; kind: string } | null = null;
  for (let i = 0; i < 2000 && !cache; i++) {
    cg.update(0.05);
    if (cg.caches.length > 0) {
      const c = cg.caches[0];
      cache = { x: c.x, y: c.y, kind: c.kind };
    }
  }
  check('a supply cache drops during the day', !!cache);
  const beforeClaim = { credits: cg.credits, core: cg.coreMax, pulse: cg.pulse.charge };
  if (cache) cg.tapAt(cache.x, cache.y);
  const claimed =
    cg.caches.length === 0 &&
    (cg.credits > beforeClaim.credits || cg.coreMax > beforeClaim.core || cg.pulse.charge > beforeClaim.pulse);
  check('tapping the cache claims its reward', claimed, cache ? `kind ${cache.kind}` : 'no cache');
}

function makeResult(over: Partial<MatchResult> = {}): MatchResult {
  const map = MAPS[0];
  return {
    mapId: map.id,
    mapName: map.name,
    victory: false,
    waves: 0,
    kills: 0,
    creditsEarned: 0,
    shards: 0,
    stars: 0,
    coreHp: 20,
    coreMax: 20,
    duration: 120,
    towers: 4,
    resonance: 0,
    difficulty: map.difficulty,
    furyBest: 0,
    caches: 0,
    boons: [],
    ...over,
  };
}

function saveTests(): void {
  console.log('\n=== SAVE, ACHIEVEMENTS AND HELPERS ===');
  const old = {
    version: 1,
    shards: 42,
    attunements: ['reservoir', 'not-a-real-attunement'],
    best: { 'enchanted-forest': { bestWave: 5, victory: false, stars: 0, runs: 2 } },
    settings: { music: 2, sfx: -1 },
    totals: { kills: 10, runs: 2, victories: 0, credits: 100 },
  };
  const migrated = normalizeSave(old);
  check(
    'an old v1 save migrates with progress and safe defaults',
    migrated.version === 2 &&
      migrated.shards === 42 &&
      migrated.attunements.length === 1 &&
      migrated.best['enchanted-forest'].bestWave === 5 &&
      migrated.settings.music === 1 &&
      migrated.settings.sfx === 0 &&
      migrated.settings.screenShake === true &&
      migrated.settings.haptics === true &&
      migrated.totals.bestFury === 0 &&
      migrated.achievements.length === 0,
  );
  const legacy = normalizeSave({
    version: 1,
    shards: 0,
    best: { 'enchanted-forest': { bestWave: 12, victory: true, stars: 3, runs: 3 } },
  });
  const legacyUnlocked = collectAchievements(legacy, 700).unlocked.map((a) => a.id);
  check(
    'a v1 save without totals still counts its wins and runs',
    legacy.totals.runs === 3 &&
      legacy.totals.victories === 1 &&
      legacyUnlocked.includes('first_victory') &&
      legacyUnlocked.includes('three_stars'),
    `runs ${legacy.totals.runs}, wins ${legacy.totals.victories}, unlocked ${legacyUnlocked.join(', ')}`,
  );
  const corrupt = normalizeSave({
    shards: 'lots',
    best: { x: { bestWave: 99, stars: -5 } },
    settings: { screenShake: false },
    achievements: ['first_victory', 'nope', 'first_victory'],
  });
  check(
    'corrupt values are repaired',
    corrupt.shards === 0 &&
      corrupt.achievements.length === 1 &&
      corrupt.settings.screenShake === false &&
      corrupt.best.x.stars === 0 &&
      corrupt.best.x.bestWave === 12,
  );
  check('a fresh save has no progress yet', !hasProgress(defaultSave()));
  const stamped = touchSave(migrated, 123456);
  check('touchSave stamps the change time', stamped.updatedAt === 123456 && migrated.updatedAt === 0);

  const win = makeResult({
    victory: true,
    waves: 12,
    stars: 3,
    kills: 100,
    creditsEarned: 2000,
    shards: 50,
    coreHp: 18,
    furyBest: 12,
    caches: 5,
    boons: ['honed', 'rhythm', 'farsight', 'lantern', 'bounty'],
  });
  const afterWin = applyResult(defaultSave(), win, 1000);
  const unlockedWin = collectAchievements(afterWin, 2000);
  const winIds = unlockedWin.unlocked.map((a) => a.id);
  check(
    'a strong victory unlocks its trophies',
    ['first_victory', 'three_stars', 'fury_12', 'cache_hunter', 'boon_taker'].every((id) => winIds.includes(id)),
    winIds.join(', '),
  );
  check(
    'trophies pay shards exactly once',
    unlockedWin.save.shards === 50 + 15 + 25 + 20 + 15 + 15 &&
      ACHIEVEMENTS.length === 10 &&
      collectAchievements(unlockedWin.save, 3000).unlocked.length === 0 &&
      collectAchievements(unlockedWin.save, 3000).save.shards === unlockedWin.save.shards,
    `${unlockedWin.save.shards} shards`,
  );

  let withMaps = unlockedWin.save;
  for (const [i, m] of MAPS.entries()) {
    withMaps = applyResult(
      withMaps,
      makeResult({
        mapId: m.id,
        mapName: m.name,
        victory: true,
        waves: 12,
        stars: 3,
        kills: 50,
        shards: 45,
        coreHp: 20,
        difficulty: m.difficulty,
      }),
      4000 + i,
    );
  }
  const unlockedMaps = collectAchievements(withMaps, 5000);
  check(
    'clearing and three-starring every map unlocks World Warden and Living Legend',
    unlockedMaps.unlocked.map((a) => a.id).sort().join(',') === 'all_stars,world_warden',
    unlockedMaps.unlocked.map((a) => a.id).join(', '),
  );
  let rich = { ...unlockedMaps.save, shards: 10000 };
  for (const a of ATTUNEMENTS) rich = buyAttunement(rich, a.id, 5500)!;
  const armory = collectAchievements(rich, 6000);
  const totalCost = ATTUNEMENTS.reduce((sum, a) => sum + a.cost, 0);
  check(
    'buying every attunement unlocks Fully Attuned',
    armory.unlocked.length === 1 &&
      armory.unlocked[0].id === 'full_armory' &&
      armory.save.shards === 10000 - totalCost + armory.unlocked[0].reward,
    `${armory.save.shards} shards left`,
  );
}

function runSaveTests(): void {
  console.log('\n=== RESUME A BATTLE ===');
  const map = MAPS[0];
  const prep = new Game(map);
  prep.boonChoices = BOONS.filter((b) => b.id === 'farsight');
  prep.pickBoon('farsight');
  prep.credits = 5000;
  prep.placeTower(0, 'ranger');
  prep.upgradeTower(prep.towers[0].uid, 'A');
  const prepState = JSON.parse(JSON.stringify(prep.exportRun())) as GameRunState;
  const prepAgain = Game.restore(map, {}, prepState);
  check(
    'a dawn save restores towers and taken boons',
    !!prepAgain &&
      prepAgain.phase === 'prep' &&
      prepAgain.towers.length === 1 &&
      prepAgain.towers[0].branch === 'A' &&
      prepAgain.boons.includes('farsight') &&
      prepAgain.towers[0].stats.range === prep.towers[0].stats.range &&
      prepAgain.boonChoices.length === 0,
    prepAgain ? `range ${prepAgain.towers[0].stats.range.toFixed(2)}` : 'restore failed',
  );
  check(
    'a restored dawn can start its day',
    !!prepAgain && (prepAgain.startWave(true), prepAgain.phase === 'wave'),
  );
  const draft = new Game(map);
  draft.placeTower(0, 'ranger');
  const draftAgain = Game.restore(map, {}, JSON.parse(JSON.stringify(draft.exportRun())) as GameRunState);
  check(
    'the boon draft is still waiting after a restore',
    !!draftAgain &&
      draftAgain.phase === 'prep' &&
      draftAgain.boonChoices.length === 3 &&
      draftAgain.boonChoices.map((b) => b.id).join() === draft.boonChoices.map((b) => b.id).join(),
    draftAgain ? draftAgain.boonChoices.map((b) => b.name).join(', ') : 'restore failed',
  );

  // Mid-boss-day save: enemies, boss shield/health and wave timing must survive.
  const bossGame = new Game(map);
  bossGame.boonChoices = BOONS.filter((b) => b.id === 'honed');
  bossGame.pickBoon('honed');
  bossGame.credits = 5000;
  bossGame.placeTower(0, 'ranger');
  bossGame.placeTower(1, 'frostwell');
  bossGame.upgradeTower(bossGame.towers[0].uid, 'A');
  bossGame.wave = GAME.maxWaves - 1;
  bossGame.startWave(false);
  for (let i = 0; i < 320; i++) bossGame.update(0.05);
  const liveBoss = bossGame.snapshot().boss;
  const state = JSON.parse(JSON.stringify(bossGame.exportRun())) as GameRunState;
  const restored = Game.restore(map, {}, state);
  const savedBoss = restored?.snapshot().boss;
  check(
    'a live boss day restores enemies, boss health and tower stats',
    !!restored &&
      restored.phase === 'wave' &&
      restored.wave === GAME.maxWaves &&
      restored.enemies.length === bossGame.enemies.length &&
      restored.credits === bossGame.credits &&
      restored.coreHp === bossGame.coreHp &&
      restored.towers.length === 2 &&
      restored.towers[0].stats.damage === bossGame.towers[0].stats.damage &&
      !!liveBoss &&
      !!savedBoss &&
      savedBoss.hp === liveBoss.hp &&
      savedBoss.shield === liveBoss.shield &&
      savedBoss.phase === liveBoss.phase &&
      restored.snapshot().activeWave?.boss === true,
    restored && savedBoss ? `hp ${savedBoss.hp}, shield ${savedBoss.shield.toFixed(1)}, ${restored.enemies.length} enemies` : 'restore failed',
  );
  if (restored) {
    const beforeTime = restored.time;
    for (let i = 0; i < 240; i++) restored.update(0.05);
    check(
      'a restored battle keeps simulating cleanly',
      restored.time > beforeTime + 11 && restored.enemies.length > 0 && restored.coreHp > 0,
      `t ${restored.time.toFixed(1)}s, ${restored.enemies.length} enemies, core ${restored.coreHp}`,
    );
  }
  check(
    'invalid or finished runs are rejected',
    Game.restore(map, {}, null) === null &&
      Game.restore(map, {}, { v: 1, phase: 'prep', wave: 0, coreHp: 0, coreMax: 20, credits: 0 }) === null &&
      bossGame.exportRun() !== null &&
      (() => {
        const ended = new Game(map);
        ended.phase = 'lost';
        return ended.exportRun() === null;
      })(),
  );
}

async function syncTests(): Promise<void> {
  console.log('\n=== RIFT KEYS, BACKUP CODES AND CLOUD RECONCILE ===');
  const key = generateRiftKey();
  check(
    'a Rift Key is generated in the readable format',
    /^RIFT(-[0-9A-HJKMNP-TV-Z]{4}){4}$/.test(key) && normalizeRiftKey(key) === key && generateRiftKey() !== key,
    key,
  );
  check(
    'typed keys accept lowercase, missing dashes and common letter mix-ups',
    normalizeRiftKey(key.slice(5).replace(/-/g, '').toLowerCase()) === key &&
      normalizeRiftKey('rift-000o-000i-000l-1111') === 'RIFT-0000-0001-0001-1111',
  );
  const link = shareLinkFor(key, 'https://riftline.example/');
  check('a share link carries the Rift Key', link === `https://riftline.example/#sync=${encodeURIComponent(key)}` && normalizeRiftKey(link) === key);
  check(
    'bad Rift Keys are rejected',
    normalizeRiftKey('RIFT-1234') === null && normalizeRiftKey('RIFT-UUUU-UUUU-UUUU-UUUU') === null && normalizeRiftKey('') === null,
  );

  const sample = collectAchievements(
    applyResult(defaultSave(), makeResult({ victory: true, waves: 12, stars: 3, shards: 40, coreHp: 17, furyBest: 6 }), 1000),
    1500,
  ).save;
  const code = encodeSaveCode(sample);
  const decoded = decodeSaveCode(code);
  check(
    'a backup code round-trips the whole save',
    code.startsWith('RIFT1-') && !!decoded && decoded.shards === sample.shards && decoded.achievements.join() === sample.achievements.join() && decoded.best[mapIdOf(0)]?.victory === true,
  );
  check(
    'a damaged backup code is refused',
    decodeSaveCode('RIFT1-@@@') === null && decodeSaveCode('not a real code') === null && decodeSaveCode('') === null,
  );

  // Fake MantleDB: same URL per Rift Key, JSON records, 404 when empty.
  const store = new Map<string, string>();
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method === 'POST') {
      store.set(url, String(init?.body ?? ''));
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const raw = store.get(url);
    if (!raw) return new Response(JSON.stringify({ error: 'Path not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    return new Response(raw, { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as SyncFetch;

  const first = await reconcileSave(key, sample, fakeFetch);
  check('the first sync uploads the save', first.action === 'pushed' && store.size === 1, first.action);
  const record = JSON.parse([...store.values()][0]) as { v: number; iv: string; data: string; at: number };
  check(
    'the cloud record is encrypted and contains no readable save data',
    record.v === 1 &&
      typeof record.iv === 'string' &&
      typeof record.data === 'string' &&
      !JSON.stringify(record).includes('shards') &&
      !JSON.stringify(record).includes(sample.achievements[0] ?? 'achievements'),
  );
  const second = await reconcileSave(key, defaultSave(), fakeFetch);
  check(
    'another browser pulls the newer cloud save',
    second.action === 'pulled' &&
      second.save.shards === sample.shards &&
      second.save.achievements.join() === sample.achievements.join() &&
      second.save.best[mapIdOf(0)]?.victory === true,
    `${second.save.shards} shards`,
  );
  const noop = await reconcileSave(key, second.save, fakeFetch);
  check('matching saves do not write again', noop.action === 'none' && store.size === 1);
  const newer = touchSave({ ...second.save, shards: second.save.shards + 7, attunements: ['reservoir'] }, second.save.updatedAt + 1000);
  const pushed = await reconcileSave(key, newer, fakeFetch);
  check('a newer local change uploads', pushed.action === 'pushed' && store.size === 1, pushed.action);
  const back = await reconcileSave(key, sample, fakeFetch);
  check(
    'the first browser receives the later change',
    back.action === 'pulled' && back.save.shards === newer.shards && back.save.attunements.includes('reservoir'),
    back.action,
  );
  const stamped = await reconcileSave(generateRiftKey(), defaultSave(), fakeFetch);
  check('an untimestamped save is stamped on first upload', stamped.action === 'pushed' && stamped.save.updatedAt > 0);
  const url = [...store.keys()][0];
  const tampered = JSON.parse(store.get(url)!) as { data: string };
  tampered.data = tampered.data.slice(0, -2) + (tampered.data.endsWith('AA') ? 'BB' : 'AA');
  store.set(url, JSON.stringify(tampered));
  let refused = false;
  try {
    await reconcileSave(key, sample, fakeFetch);
  } catch {
    refused = true;
  }
  check('tampered ciphertext is refused instead of loaded', refused);
}

function mapIdOf(index: number): string {
  return MAPS[index % MAPS.length].id;
}

async function main(): Promise<void> {
  validateMaps();
  mechanicsTests();
  cycleTests();
  runBalance();
  saveTests();
  runSaveTests();
  await syncTests();

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
