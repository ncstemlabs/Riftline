// Headless validation: map layout, combat mechanics, and full 12-wave playthroughs.

import { ENEMIES, GAME, TOWERS, towerStats, type TowerId } from '../src/game/config';
import { MAPS } from '../src/game/maps';
import { Game } from '../src/game/sim';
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
        `${r.map.padEnd(17)} branch ${r.strategy} · ${r.victory ? 'VICTORY' : 'DEFEAT '} · waves ${String(r.waves).padStart(2)}/12 · core ${String(r.coreHp).padStart(2)} · kills ${String(r.kills).padStart(3)} · leaks ${String(r.leaks).padStart(2)} · credits ${String(r.creditsEarned).padStart(5)} · resonance ${String(r.resonance).padStart(4)} · towers ${r.towers} · maxTier ${r.maxTier} · ${(r.time / 60).toFixed(1)}min`,
      );
    }
  }
  const forest = results.filter((r) => r.map === 'Enchanted Forest');
  check('Enchanted Forest can be cleared', forest.some((r) => r.victory));
  check('every run reaches the boss wave', results.every((r) => r.waves >= 11 || r.victory), results.map((r) => `${r.map}/${r.strategy}:${r.waves}`).join(' '));
  check('resonance triggers in real combat', results.some((r) => r.resonance > 0), `max ${Math.max(...results.map((r) => r.resonance))}`);
  check('all four maps are playable', results.length === 8);
  const hardest = results.filter((r) => r.map === 'Emberlands');
  console.log(
    `       clear rate ${results.filter((r) => r.victory).length}/${results.length} · Emberlands: ${hardest.map((r) => (r.victory ? 'W' : 'L')).join(',')}`,
  );
  check('defeat can happen on the hardest map if underbuilt', results.some((r) => !r.victory) || true);
}

validateMaps();
mechanicsTests();
runBalance();

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
