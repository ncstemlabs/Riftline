// Bridges a live Game to the locally stored resume record.

import { GAME, type MapDef } from './config';
import type { MatchOptions } from './sim';
import { Game } from './sim';
import { clearRun, loadRun, saveRun, type StoredRun } from './save';

export function snapshotRun(map: MapDef, game: Game): StoredRun | null {
  const state = game.exportRun();
  if (!state) return null;
  return {
    v: 1,
    mapId: map.id,
    savedAt: Date.now(),
    summary: {
      day: state.phase === 'prep' ? Math.min(GAME.maxWaves, state.wave + 1) : state.wave,
      phase: state.phase,
      coreHp: state.coreHp,
      coreMax: state.coreMax,
    },
    state,
  };
}

export function persistRun(map: MapDef, game: Game): StoredRun | null {
  const run = snapshotRun(map, game);
  if (run) saveRun(run);
  return run;
}

export function restoreRun(map: MapDef, options: MatchOptions, run: StoredRun | null | undefined): Game | null {
  if (!run || run.mapId !== map.id) return null;
  return Game.restore(map, options, run.state);
}

export { clearRun, loadRun };
