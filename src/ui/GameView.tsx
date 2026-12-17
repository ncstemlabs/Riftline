import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BOONS_BY_ID,
  ENEMIES,
  TARGET_MODES,
  TOWERS,
  TOWER_ORDER,
  enemyPreviewStats,
  type MapDef,
  type TargetMode,
  type TowerId,
} from '../game/config';
import { Game, type GameSnapshot, type MatchResult, type SelectedTowerView } from '../game/sim';
import { matchOptions, type AchievementDef, type SaveData, type StoredRun } from '../game/save';
import { clearRun, persistRun, restoreRun } from '../game/run';
import { Renderer } from '../game/render/renderer';
import { AudioEngine } from '../game/audio';
import { EnemyIcon, TowerIcon } from './CanvasArt';
import { Icon } from './icons';
import { ResultsOverlay } from './Menus';
import { HowToPlayContent } from './HowToPlay';

interface GameViewProps {
  map: MapDef;
  save: SaveData;
  audio: AudioEngine;
  /** A locally saved battle to restore instead of starting fresh. */
  resume: StoredRun | null;
  lastUnlocked: AchievementDef[];
  nextMapName: string | null;
  onExit: () => void;
  onRetry: () => void;
  onContinue: (nextMapId?: string) => void;
  onResult: (result: MatchResult) => void;
  onSettingsChange: (settings: SaveData['settings']) => void;
}

export function GameView({
  map,
  save,
  audio,
  resume,
  lastUnlocked,
  nextMapName,
  onExit,
  onRetry,
  onContinue,
  onResult,
  onSettingsChange,
}: GameViewProps) {
  const gameRef = useRef<Game | null>(null);
  if (gameRef.current === null) {
    const options = matchOptions(save);
    gameRef.current = (resume ? restoreRun(map, options, resume) : null) ?? new Game(map, options);
  }
  const game = gameRef.current;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const resultSent = useRef(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const [snap, setSnap] = useState<GameSnapshot>(() => game.snapshot());
  const hapticRef = useRef({ core: game.coreHp, boss: game.enemies.some((e) => e.type === 'boss' && !e.dead), ended: false });
  const [fullscreen, setFullscreen] = useState(false);
  const [sheet, setSheet] = useState<'help' | 'intel' | null>(null);
  const [fsNote, setFsNote] = useState<string | null>(null);
  const sheetWasPaused = useRef(false);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef({ moved: 0, lastX: 0, lastY: 0, pinch: 0, active: false });

  const refresh = useCallback(() => setSnap(game.snapshot()), [game]);

  // Canvas lifecycle and the single game loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const renderer = new Renderer(canvas, game);
    rendererRef.current = renderer;
    if (import.meta.env.DEV) {
      (window as unknown as { __riftline?: { game: Game; renderer: Renderer } }).__riftline = { game, renderer };
    }
    const doResize = () => {
      const rect = wrap.getBoundingClientRect();
      renderer.resize(Math.max(320, rect.width), Math.max(320, rect.height), window.devicePixelRatio || 1);
    };
    doResize();
    const ro = new ResizeObserver(doResize);
    ro.observe(wrap);
    let raf = 0;
    let last = performance.now();
    let lastSnap = 0;
    let runClock = 0;
    let runCleared = false;
    const loop = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, (time - last) / 1000));
      last = time;
      game.update(dt);
      renderer.frame(dt);
      const sounds = game.drainAudio();
      for (const sound of sounds) audio.play(sound);
      if (game.phase === 'won' || game.phase === 'lost') {
        if (!runCleared) {
          runCleared = true;
          clearRun();
        }
        if (!resultSent.current) {
          resultSent.current = true;
          if (game.result) onResultRef.current(game.result);
          audio.setIntensity(0);
          setSnap(game.snapshot());
        }
      } else {
        runClock += dt;
        if (runClock >= 1.2) {
          runClock = 0;
          persistRun(map, game);
        }
      }
      if (time - lastSnap > 110) {
        lastSnap = time;
        setSnap(game.snapshot());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      rendererRef.current = null;
    };
  }, [game, audio, map]);

  // Keep the active battle safe when the tab is hidden or closed, and register
  // it right away so leaving through the menu always has something to resume.
  useEffect(() => {
    const flush = () => {
      if (game.phase !== 'won' && game.phase !== 'lost') persistRun(map, game);
    };
    if (game.phase !== 'won' && game.phase !== 'lost') persistRun(map, game);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [game, map]);

  useEffect(() => {
    game.shakeScale = save.settings.screenShake ? 1 : 0;
  }, [game, save.settings.screenShake]);

  // Optional haptics: core leaks, the boss arriving, and the final result.
  useEffect(() => {
    const h = hapticRef.current;
    const boss = !!snap.boss;
    const ended = snap.phase === 'won' || snap.phase === 'lost';
    if (save.settings.haptics && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (snap.coreHp < h.core) navigator.vibrate(35);
      else if (boss && !h.boss) navigator.vibrate([20, 30, 45]);
      else if (ended && !h.ended) navigator.vibrate(snap.phase === 'won' ? [30, 40, 60] : 130);
    }
    h.core = snap.coreHp;
    h.boss = boss;
    h.ended = ended;
  }, [snap, save.settings.haptics]);

  useEffect(() => {
    return () => {
      audio.setIntensity(0);
    };
  }, [audio]);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && game.phase !== 'won' && game.phase !== 'lost' && !game.paused) {
        game.paused = true;
        setSnap(game.snapshot());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [game]);

  useEffect(() => {
    audio.setIntensity(snap.boss ? 1 : 0);
  }, [audio, snap.boss]);

  // The dawn draft is a modal: move focus onto its first card when it opens.
  const draftOpen = snap.phase === 'prep' && !snap.paused && snap.boonChoices.length > 0 && sheet === null;
  const firstFocusRun = useRef(true);
  useEffect(() => {
    if (draftOpen) {
      const draftEl = document.querySelector('.boon-sheet');
      if (draftEl && !draftEl.contains(document.activeElement)) {
        document.querySelector<HTMLButtonElement>('.boon-sheet .boon-card')?.focus();
      }
      return;
    }
    if (firstFocusRun.current) {
      firstFocusRun.current = false;
      return;
    }
    if (sheet === 'help') {
      document.querySelector<HTMLButtonElement>('.help-overlay .hud-sheet-head .icon-btn')?.focus();
    } else if (sheet === 'intel') {
      document.querySelector<HTMLButtonElement>('.intel-sheet .icon-btn')?.focus();
    } else if (snap.paused) {
      // Back on the pause panel after a sheet closed: land on a control inside it.
      document.querySelector<HTMLButtonElement>('.pause-utility .btn')?.focus();
    }
  }, [draftOpen, sheet, snap.paused]);

  const selectBuild = useCallback(
    (type: TowerId) => {
      if (game.buildType === type) game.setBuildType(null);
      else game.setBuildType(type);
      audio.play('click');
      refresh();
    },
    [game, audio, refresh],
  );

  const togglePause = useCallback(() => {
    if (game.phase === 'won' || game.phase === 'lost') return;
    game.togglePause();
    audio.play('click');
    refresh();
  }, [game, audio, refresh]);

  const openPause = useCallback(() => {
    if (game.phase === 'won' || game.phase === 'lost') return;
    if (!game.paused) game.paused = true;
    audio.play('click');
    refresh();
  }, [game, audio, refresh]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      audio.play('click');
      return;
    }
    if (!document.fullscreenEnabled) {
      setFsNote('Full screen is blocked inside this frame. Open the game in its own tab, then press F.');
      window.setTimeout(() => setFsNote(null), 5600);
      audio.play('error');
      return;
    }
    void document.documentElement
      .requestFullscreen?.()
      .then(() => audio.play('click'))
      .catch(() => {
        setFsNote('The browser refused full screen. Try the same button in a new tab.');
        window.setTimeout(() => setFsNote(null), 5600);
        audio.play('error');
      });
  }, [audio]);

  // One owner for the two paused sheets (Help and Day intel): both pause the run
  // and restore the previous pause state when they close.
  const openSheet = useCallback(
    (kind: 'help' | 'intel') => {
      sheetWasPaused.current = game.paused;
      if (game.phase !== 'won' && game.phase !== 'lost') game.paused = true;
      setSheet(kind);
      audio.play('click');
      refresh();
    },
    [game, audio, refresh],
  );

  const closeSheet = useCallback(() => {
    setSheet(null);
    if (!sheetWasPaused.current && game.phase !== 'won' && game.phase !== 'lost') game.paused = false;
    audio.play('click');
    refresh();
  }, [game, audio, refresh]);

  const skipBoon = useCallback(() => {
    if (game.skipBoon()) audio.play('click');
    refresh();
  }, [game, audio, refresh]);

  const startWave = useCallback(() => {
    game.startWave(true);
    refresh();
  }, [game, refresh]);

  // Leaving mid-battle saves the fight so the menu can offer Resume battle.
  const leaveBattle = useCallback(() => {
    if (game.phase !== 'won' && game.phase !== 'lost') persistRun(map, game);
    onExit();
  }, [game, map, onExit]);

  const cancelModes = useCallback(() => {
    if (game.pulse.armed) game.cancelPulse();
    else if (game.buildType) game.setBuildType(null);
    else if (game.selectedUid !== null) game.selectTower(null);
    refresh();
  }, [game, refresh]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
      const key = event.key.toLowerCase();
      // A focused button owns Space and Enter, so keyboard users can activate it.
      if ((key === ' ' || key === 'enter') && target && target.closest('button, [role="button"]')) return;
      const ended = game.phase === 'won' || game.phase === 'lost';
      // A full-screen sheet or result owns the keyboard. Never drive the
      // hidden battlefield from behind an opaque overlay.
      if (sheet) {
        if (key === 'escape') {
          event.preventDefault();
          closeSheet();
        }
        return;
      }
      if (ended) return;
      if (game.paused) {
        if (key === ' ' || key === 'p' || key === 'escape') {
          event.preventDefault();
          togglePause();
        }
        return;
      }
      // The dawn boon draft is a modal too: send no gameplay shortcut to the
      // battlefield behind it, and keep Tab cycling inside the draft.
      if (game.phase === 'prep' && game.boonChoices.length > 0) {
        if (key === 'tab') {
          const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.boon-sheet button:not(:disabled)'));
          if (buttons.length > 0) {
            event.preventDefault();
            const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = at === -1 ? (event.shiftKey ? buttons.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
            buttons[next].focus();
          }
        }
        return;
      }
      if (key === ' ' || key === 'p') {
        event.preventDefault();
        togglePause();
      } else if (key === 'escape') {
        cancelModes();
      } else if (key === 'h' || key === '?') {
        event.preventDefault();
        openSheet('help');
      } else if (key === 'u' || key === 's') {
        const uid = game.selectedUid;
        if (uid !== null) {
          if (key === 'u') game.upgradeTower(uid, 'A');
          else game.sellTower(uid);
          refresh();
        }
      } else if (key === 'q') {
        if (game.pulse.armed) game.cancelPulse();
        else game.armPulse();
        refresh();
      } else if (key === 'f') {
        toggleFullscreen();
      } else if (['1', '2', '3', '4'].includes(key)) {
        const type = TOWER_ORDER[Number(key) - 1];
        if (type) selectBuild(type);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelModes, closeSheet, game, openSheet, refresh, selectBuild, sheet, toggleFullscreen, togglePause]);

  // Pointer clicks must not leave focus on a HUD button, or Space would press
  // that button again instead of pausing. Keyboard (Tab) focus is untouched.
  useEffect(() => {
    const onPointerUp = (event: PointerEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && el.tagName === 'BUTTON' && event.target instanceof Node && el.contains(event.target)) el.blur();
    };
    window.addEventListener('pointerup', onPointerUp);
    return () => window.removeEventListener('pointerup', onPointerUp);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      rendererRef.current?.zoomBy(event.deltaY > 0 ? 0.9 : 1.1, event.clientX - rect.left, event.clientY - rect.top);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    audio.unlock();
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Some browsers refuse capture on synthetic pointers.
    }
    const points = pointersRef.current;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 1) {
      dragRef.current = { moved: 0, lastX: event.clientX, lastY: event.clientY, pinch: 0, active: true };
      rendererRef.current?.setPointer(event.clientX, event.clientY, true);
    } else if (points.size === 2) {
      const [a, b] = [...points.values()];
      dragRef.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      dragRef.current.moved = 99;
      rendererRef.current?.setPointer(0, 0, false);
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const points = pointersRef.current;
    if (!points.has(event.pointerId)) {
      renderer.setPointer(event.clientX, event.clientY, true);
      return;
    }
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const drag = dragRef.current;
    if (points.size >= 2) {
      const [a, b] = [...points.values()];
      const spread = Math.hypot(a.x - b.x, a.y - b.y);
      if (drag.pinch > 0 && spread > 0) {
        renderer.zoomBy(spread / drag.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      drag.pinch = spread;
      return;
    }
    if (!drag.active) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 9) {
      renderer.panBy(dx, dy);
      renderer.setPointer(0, 0, false);
    }
  };

  const finishPointer = (event: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    const points = pointersRef.current;
    const had = points.delete(event.pointerId);
    if (!had) return;
    const drag = dragRef.current;
    if (points.size === 0) {
      drag.active = false;
      drag.pinch = 0;
      if (!cancelled && drag.moved <= 9) {
        const renderer = rendererRef.current;
        if (renderer) {
          const rect = renderer.canvas.getBoundingClientRect();
          if (renderer.clickMinimap(event.clientX - rect.left, event.clientY - rect.top)) {
            refresh();
            return;
          }
          const tile = renderer.toTile(event.clientX, event.clientY);
          renderer.setPointer(event.clientX, event.clientY, true);
          game.tapAt(tile.x, tile.y);
          refresh();
        }
      }
    } else if (points.size === 1) {
      const [only] = [...points.values()];
      dragRef.current = { moved: 99, lastX: only.x, lastY: only.y, pinch: 0, active: true };
    }
  };

  const onPointerLeave = () => {
    rendererRef.current?.setPointer(0, 0, false);
  };

  const onContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    cancelModes();
  };

  const endPhase = snap.phase === 'won' || snap.phase === 'lost';
  const cursorClass = game.pulse.armed || game.buildType ? ' crosshair' : '';

  return (
    <div className={`game-screen${snap.selected ? ' has-panel' : ''}`} ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className={`battlefield${cursorClass}`}
        role="application"
        aria-label={`${map.name} battlefield. Select towers from the toolbar and place them on stone pads.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finishPointer(event, false)}
        onPointerCancel={(event) => finishPointer(event, true)}
        onPointerLeave={onPointerLeave}
        onContextMenu={onContextMenu}
      />

      <TopHud
        snap={snap}
        fullscreen={fullscreen}
        onPause={togglePause}
        onOpenMenu={openPause}
        onSpeed={(speed) => {
          game.setSpeed(speed);
          audio.play('click');
          refresh();
        }}
      />

      <div className="camera-rail" role="group" aria-label="Battlefield camera">
        <button className="icon-btn small" onClick={() => rendererRef.current?.zoomBy(1.2)} aria-label="Zoom in" title="Zoom in">
          <Icon name="plus" size={15} />
        </button>
        <button className="icon-btn small" onClick={() => rendererRef.current?.zoomBy(0.84)} aria-label="Zoom out" title="Zoom out">
          <Icon name="minus" size={15} />
        </button>
        <button
          className="icon-btn small"
          onClick={() => rendererRef.current?.surveyView()}
          aria-label="Fit the whole battlefield"
          title="Fit the whole battlefield"
        >
          <Icon name="map" size={15} />
        </button>
        <button
          className="icon-btn small"
          onClick={() => rendererRef.current?.resetView()}
          aria-label="Center the battlefield"
          title="Center and resume the default view"
        >
          <Icon name="target" size={15} />
        </button>
      </div>

      {fsNote && <div className="game-toast">{fsNote}</div>}

      {snap.boss && <BossBar boss={snap.boss} />}

      {!snap.paused && !endPhase && sheet === null && snap.phase === 'prep' && snap.boonChoices.length > 0 && (
        <div className="overlay boon-overlay">
          <div className="boon-sheet panel ornate" role="dialog" aria-modal="true" aria-label="Choose a Rift Boon">
            <div className="boon-sheet-head">
              <span className="eyebrow">Dawn of day {Math.min(snap.maxWaves, snap.wave + 1)}</span>
              <h2>Choose a Rift Boon</h2>
              <p>One free blessing shapes the whole run. Dawn waits for your choice.</p>
            </div>
            <div className="boon-list">
              {snap.boonChoices.map((b) => (
                <button
                  key={b.id}
                  className={`boon-card rarity-${b.rarity}`}
                  onClick={() => {
                    audio.unlock();
                    if (game.pickBoon(b.id)) audio.play('boon');
                    refresh();
                  }}
                >
                  <span className="boon-card-icon">
                    <Icon name={b.icon} size={22} />
                  </span>
                  <span className="boon-card-copy">
                    <span className="boon-card-top">
                      <strong>{b.name}</strong>
                      <em className="boon-rarity">{b.rarity}</em>
                    </span>
                    <span className="boon-card-blurb">{b.blurb}</span>
                  </span>
                  <span className="boon-card-go" aria-hidden="true">
                    <Icon name="chevronRight" size={18} />
                  </span>
                </button>
              ))}
            </div>
            <button className="boon-skip" onClick={skipBoon}>
              Skip the boon
            </button>
          </div>
        </div>
      )}

      {snap.announcement && (
        <div
          key={`${snap.announcement.title}-${snap.announcement.subtitle}`}
          className={`announcement${snap.announcement.boss ? ' boss' : ''}`}
          aria-live="polite"
        >
          <span className="announcement-title">{snap.announcement.title}</span>
          <span className="announcement-sub">{snap.announcement.subtitle}</span>
        </div>
      )}

      <DayPreview snap={snap} onOpen={() => openSheet('intel')} />

      <div className="notices" role="status" aria-live="polite">
        {snap.notices
          .slice(-2)
          .reverse()
          .map((n) => (
            <div key={n.id} className={`notice ${n.kind}`}>
              <span className="notice-glyph" aria-hidden="true" />
              {n.text}
            </div>
          ))}
      </div>

      {snap.selected && (
        <TowerPanel
          key={snap.selected.uid}
          tower={snap.selected}
          credits={snap.credits}
          onClose={() => {
            game.selectTower(null);
            refresh();
          }}
          onUpgrade={(branch) => {
            game.upgradeTower(snap.selected!.uid, branch);
            refresh();
          }}
          onSell={() => {
            game.sellTower(snap.selected!.uid);
            refresh();
          }}
          onTarget={(mode) => {
            game.setTargeting(snap.selected!.uid, mode);
            refresh();
          }}
        />
      )}

      <div className="bottom-ui">
        <div className="wave-control panel">
          {snap.phase === 'prep' ? (
            <>
              <span className="eyebrow">Dawn — make ready</span>
              <div className="wave-control-row">
                <div>
                  <strong>Day {Math.min(snap.maxWaves, snap.wave + 1)}</strong>
                  <span className="wave-control-sub">
                    {snap.autoStart
                      ? snap.prepRemaining > 0
                        ? `Auto-start in ${Math.ceil(snap.prepRemaining)}s`
                        : 'Starting…'
                      : 'Ready when you are'}
                  </span>
                </div>
                <button className="btn btn-primary btn-start" onClick={startWave} disabled={snap.prepRemaining <= 0 && snap.autoStart}>
                  Start day
                  {snap.earlyBonus > 0 && <span className="early-chip">+{snap.earlyBonus}</span>}
                </button>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={snap.autoStart}
                  onChange={(e) => {
                    game.setAutoStart(e.target.checked);
                    audio.play('click');
                    refresh();
                  }}
                />
                <span className="switch-track" aria-hidden="true">
                  <span />
                </span>
                Auto-start
              </label>
            </>
          ) : (
            <>
              <span className="eyebrow">{snap.phase === 'wave' ? 'Hold until nightfall' : 'Battle'}</span>
              <div className="wave-control-row">
                <div>
                  <strong>Day {snap.wave} of {snap.maxWaves}</strong>
                  <span className="wave-control-sub">{snap.queuedEnemies} enemies remaining</span>
                </div>
                <span className="live-dot" aria-label="Day live" />
              </div>
            </>
          )}
        </div>

        <Toolbar
          snap={snap}
          selectedType={game.buildType}
          onSelect={selectBuild}
          onPulse={() => {
            if (game.pulse.armed) game.cancelPulse();
            else game.armPulse();
            audio.play('click');
            refresh();
          }}
        />
      </div>

      {sheet === 'intel' && (
        <IntelSheet snap={snap} map={map} onClose={closeSheet} />
      )}

      {sheet === 'help' && (
        <div className="overlay help-overlay">
          <div className="hud-sheet panel ornate" role="dialog" aria-modal="true" aria-label="How to play">
            <header className="hud-sheet-head">
              <div>
                <span className="eyebrow">Field manual</span>
                <h2>How to play</h2>
              </div>
              <button className="icon-btn small" onClick={closeSheet} aria-label="Close help">
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="hud-sheet-scroll">
              <HowToPlayContent compact />
            </div>
          </div>
        </div>
      )}

      {snap.paused && !endPhase && sheet === null && (
        <PauseOverlay
          settings={save.settings}
          boons={snap.boons}
          onSettingsChange={onSettingsChange}
          onResume={togglePause}
          onRestart={onRetry}
          onMenu={leaveBattle}
          onHelp={() => openSheet('help')}
          onFullscreen={toggleFullscreen}
        />
      )}

      {endPhase && snap.result && (
        <ResultsOverlay
          result={snap.result}
          unlocked={lastUnlocked}
          nextMapName={nextMapName}
          onContinue={() => onContinue()}
          onRetry={onRetry}
          onMenu={onExit}
        />
      )}
    </div>
  );
}

function TopHud({
  snap,
  fullscreen,
  onPause,
  onOpenMenu,
  onSpeed,
}: {
  snap: GameSnapshot;
  fullscreen: boolean;
  onPause: () => void;
  onOpenMenu: () => void;
  onSpeed: (speed: number) => void;
}) {
  const displayWave = Math.min(snap.maxWaves, snap.waveActive ? snap.wave : snap.wave + 1);
  const corePct = Math.max(0, (snap.coreHp / snap.coreMax) * 100);
  return (
    <div className="hud-top">
      <div className="hud-row hud-row-main">
        <div className="hud-chips">
          <div className="hud-chip core-chip" title="Core integrity">
            <Icon name="heart" size={17} />
            <div className="hud-chip-text">
              <span className={`hud-value${snap.coreHp <= 5 ? ' danger' : ''}`}>
                {snap.coreHp}
                <em>/{snap.coreMax}</em>
              </span>
              <span className="hud-label">Core</span>
            </div>
            <div className="core-track" aria-hidden="true">
              <span style={{ width: `${corePct}%` }} />
            </div>
          </div>

          <div className="hud-chip credit-chip" title="Credits">
            <Icon name="coin" size={17} />
            <div className="hud-chip-text">
              <span className="hud-value">{snap.credits}</span>
              <span className="hud-label">Credits</span>
            </div>
          </div>

          {snap.waveActive && snap.fury.streak >= 2 && <FuryChip fury={snap.fury} />}
        </div>

        <div className="wave-chip day-chip" title="Day">
          <span className="wave-chip-label">{snap.waveActive ? 'Day' : 'Next'}</span>
          <strong>{displayWave}</strong>
          <em>/{snap.maxWaves}</em>
        </div>
      </div>

      <div className="hud-row hud-row-tools">
        <div className="speed-group" role="group" aria-label="Game speed">
          <button className={snap.speed === 1 ? 'active' : ''} onClick={() => onSpeed(1)} aria-pressed={snap.speed === 1}>
            1×
          </button>
          <button className={snap.speed === 2 ? 'active' : ''} onClick={() => onSpeed(2)} aria-pressed={snap.speed === 2}>
            2×
          </button>
          {snap.maxSpeed >= 3 && (
            <button className={snap.speed === 3 ? 'active' : ''} onClick={() => onSpeed(3)} aria-pressed={snap.speed === 3}>
              3×
            </button>
          )}
        </div>
        <SkyDial snap={snap} />
        <div className="hud-actions">
          <button className="icon-btn" onClick={onPause} aria-label={snap.paused ? 'Resume game' : 'Pause game'}>
            <Icon name={snap.paused ? 'play' : 'pause'} />
          </button>
          <button className="icon-btn" onClick={onOpenMenu} aria-label="Open menu">
            <Icon name="menu" />
          </button>
        </div>
      </div>
      <span className="sr-only">{fullscreen ? 'Fullscreen active' : 'Windowed'}</span>
    </div>
  );
}

function FuryChip({ fury }: { fury: GameSnapshot['fury'] }) {
  const pct = Math.max(0, Math.min(1, fury.timer / fury.window));
  const left = Math.max(0, fury.next - fury.streak);
  return (
    <div
      className="hud-chip fury-chip"
      role="status"
      title={`Rift Fury: ${fury.streak} kills in a row. ${left} more for bonus credits.`}
      aria-label={`Rift Fury streak ${fury.streak}. ${left} more kills for a bonus.`}
    >
      <Icon name="flame" size={17} />
      <div className="hud-chip-text">
        <span className="hud-value">×{fury.streak}</span>
        <span className="hud-label">Fury</span>
      </div>
      <span className="fury-timer" aria-hidden="true">
        <i style={{ width: `${pct * 100}%` }} />
      </span>
    </div>
  );
}

function SkyDial({ snap }: { snap: GameSnapshot }) {
  const pct = Math.round(Math.max(0, Math.min(1, snap.light)) * 100);
  const label =
    snap.dayPhase === 'morning' ? 'Morning' : snap.dayPhase === 'day' ? 'Daylight' : snap.dayPhase === 'dusk' ? 'Dusk' : 'Night';
  const sunUp = snap.light > 0.35;
  return (
    <div className={`sky-dial phase-${snap.dayPhase}`} role="status" aria-label={`${label}. Light ${pct} percent.`}>
      <div className="sky-dial-main">
        <span className="sky-dial-icon">
          <Icon name={sunUp ? 'sun' : 'moon'} size={14} />
        </span>
        <span className="sky-dial-text">
          <strong>{label}</strong>
          <em>
            {snap.nightBoost > 0.01 ? `Enemies +${Math.round(snap.nightBoost * 100)}% speed` : sunUp ? 'Full light' : 'Night'}
          </em>
        </span>
        {snap.boons.length > 0 && (
          <span className="sky-boons" aria-label={`${snap.boons.length} boons taken`}>
            {snap.boons.slice(-3).map((id, i) => {
              const def = BOONS_BY_ID[id];
              return def ? (
                <span key={`${id}-${i}`} className={`sky-boon rarity-${def.rarity}`} title={`${def.name}: ${def.blurb}`}>
                  <Icon name={def.icon} size={12} />
                </span>
              ) : null;
            })}
          </span>
        )}
      </div>
      <span className="sky-dial-track" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

/** Next-day summary card. Tap it to open the full enemy intel sheet. */
function DayPreview({ snap, onOpen }: { snap: GameSnapshot; onOpen: () => void }) {
  // On the final day there is no next day left: show the boss day that is live now.
  const live = !snap.nextWave && !!snap.activeWave;
  const next = snap.nextWave ?? snap.activeWave;
  return (
    <div className="wave-preview panel">
      <button className="wp-main" onClick={onOpen} aria-label={next ? `Open day intel for ${next.name}` : 'Open day intel'}>
        <span className="wave-preview-head">
          <span className="eyebrow">{next ? (live ? 'Final day · Live' : 'Next day') : 'Final stand'}</span>
          <span className="wp-intel-hint">
            <Icon name="eye" size={13} /> Intel
          </span>
        </span>
        {next ? (
          <>
            <span className="wave-preview-name">{next.name}</span>
            <span className="enemy-chips">
              {next.groups.map((g) => (
                <span className={`enemy-chip${g.type === 'boss' ? ' boss' : ''}`} key={g.type} title={ENEMIES[g.type].name}>
                  <EnemyIcon type={g.type} className="enemy-chip-icon" />
                  <span className="enemy-chip-count">{g.count}</span>
                </span>
              ))}
            </span>
          </>
        ) : (
          <span className="wave-preview-empty">The rift is silent.</span>
        )}
      </button>
      {snap.nextWave2 && (
        <div className="wave-preview-next">
          <span className="eyebrow">Then · {snap.nextWave2.name}</span>
          <span className="enemy-chips small">
            {snap.nextWave2.groups.map((g) => (
              <span className={`enemy-chip${g.type === 'boss' ? ' boss' : ''}`} key={g.type} title={ENEMIES[g.type].name}>
                <EnemyIcon type={g.type} className="enemy-chip-icon" />
                <span className="enemy-chip-count">{g.count}</span>
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
}

/** Field guide for the coming day: enemy health, armour, speed and reward. */
function IntelSheet({ snap, map, onClose }: { snap: GameSnapshot; map: MapDef; onClose: () => void }) {
  const live = !snap.nextWave && !!snap.activeWave;
  const days = [snap.nextWave ?? snap.activeWave, snap.nextWave ? snap.nextWave2 : null].filter(
    (d): d is NonNullable<GameSnapshot['nextWave']> => d !== null,
  );
  return (
    <div className="overlay intel-overlay">
      <div className="intel-sheet panel ornate" role="dialog" aria-modal="true" aria-label="Day intel">
        <header className="intel-head">
          <div>
            <span className="eyebrow">Day intel</span>
            <h2>{days.length > 0 ? `Day ${days[0].index} · ${days[0].name}` : 'The rift is silent'}</h2>
          </div>
          <button className="icon-btn small" onClick={onClose} aria-label="Close day intel">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="intel-scroll">
          {days.length === 0 && <p className="intel-empty">No enemies remain. The core is safe.</p>}
          {days.map((day, i) => (
            <section className="intel-day" key={day.index}>
              <div className="intel-day-head">
                <span className="eyebrow">
                  {i === 0
                    ? live
                      ? 'On the road now'
                      : day.boss
                        ? 'Next · Final day'
                        : 'Next day'
                    : `Then · Day ${day.index}`}
                </span>
                <h3>{day.name}</h3>
              </div>
              <div className="intel-list">
                {day.groups.map((g) => {
                  const def = ENEMIES[g.type];
                  const boss = g.type === 'boss';
                  const stats = enemyPreviewStats(g.type, day.index, map);
                  return (
                    <article className={`intel-row${boss ? ' boss' : ''}`} key={g.type}>
                      <span className="intel-icon">
                        <EnemyIcon type={g.type} className="intel-enemy-icon" />
                      </span>
                      <div className="intel-copy">
                        <div className="intel-name">
                          <strong>{def.name}</strong>
                          <span className="intel-count">×{g.count}</span>
                        </div>
                        <p>{def.blurb}</p>
                        <div className="intel-stats">
                          <span title="Health">
                            <Icon name="heart" size={13} /> {stats.hp}
                          </span>
                          <span title="Armour">
                            <Icon name="target" size={13} /> {stats.armor}
                          </span>
                          <span title="Speed in tiles per second">
                            <Icon name="speed" size={13} /> {stats.speed.toFixed(2)}
                          </span>
                          <span title="Credits per kill">
                            <Icon name="coin" size={13} /> {stats.reward}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
          <p className="intel-foot">
            Health, armour and speed are exact for this battlefield. Armour is taken off every small hit unless a tower pierces it.
          </p>
        </div>
        <button className="btn btn-primary intel-close" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  );
}

function BossBar({ boss }: { boss: NonNullable<GameSnapshot['boss']> }) {
  const hpPct = Math.max(0, (boss.hp / boss.max) * 100);
  const shieldPct = boss.maxShield > 0 ? Math.max(0, (boss.shield / boss.maxShield) * 100) : 0;
  return (
    <div className="boss-bar" role="status" aria-label="Rift Guardian health">
      <div className="boss-head">
        <span className="boss-name">The Rift Guardian</span>
        <span className="boss-phase">Phase {boss.phase}</span>
      </div>
      <div className="boss-track">
        <span className="boss-hp" style={{ width: `${hpPct}%` }} />
        <span className="boss-shield" style={{ width: `${shieldPct}%` }} />
      </div>
    </div>
  );
}

function Toolbar({
  snap,
  selectedType,
  onSelect,
  onPulse,
}: {
  snap: GameSnapshot;
  selectedType: TowerId | null;
  onSelect: (type: TowerId) => void;
  onPulse: () => void;
}) {
  const chargePct = Math.min(1, snap.pulse.charge / snap.pulse.max);
  return (
    <div className="toolbar">
      <div className="tower-dock" role="group" aria-label="Build towers">
        {TOWER_ORDER.map((id, index) => {
          const def = TOWERS[id];
          const affordable = snap.canAfford[id];
          const active = selectedType === id;
          return (
            <button
              key={id}
              className={`tower-btn${active ? ' active' : ''}${affordable ? '' : ' unaffordable'}`}
              onClick={() => onSelect(id)}
              title={`${def.name} — ${def.role}. ${def.cost} credits. Hotkey ${index + 1}.`}
              aria-pressed={active}
            >
              <span className="tower-hotkey">{index + 1}</span>
              <TowerIcon type={id} className="tower-btn-art" />
              <span className="tower-btn-meta">
                <span className="tower-btn-name">{def.name}</span>
                <span className="tower-btn-cost">
                  <Icon name="coin" size={12} />
                  {def.cost}
                </span>
              </span>
            </button>
          );
        })}
        <div className="dock-divider" aria-hidden="true" />
        <button
          className={`pulse-btn${snap.pulse.armed ? ' armed' : ''}${snap.pulse.ready ? ' ready' : ''}`}
          onClick={onPulse}
          disabled={snap.phase !== 'wave' || !snap.pulse.ready}
          title="Core Pulse: slow every enemy in a chosen area. Charge it by defeating enemies, then use it during a day."
          aria-label={`Core Pulse, ${Math.round(chargePct * 100)} percent charged`}
        >
          <svg className="pulse-ring" viewBox="0 0 64 64" aria-hidden="true">
            <circle className="pulse-ring-bg" cx="32" cy="32" r="27" />
            <circle
              className="pulse-ring-fill"
              cx="32"
              cy="32"
              r="27"
              strokeDasharray={2 * Math.PI * 27}
              strokeDashoffset={2 * Math.PI * 27 * (1 - chargePct)}
            />
          </svg>
          <span className="pulse-icon">
            <Icon name="pulse" size={22} />
          </span>
          <span className="pulse-meta">
            <span className="pulse-name">Core Pulse</span>
            <span className="pulse-state">
              {snap.pulse.armed
                ? 'Click battlefield'
                : snap.phase !== 'wave'
                  ? 'Day only'
                  : snap.pulse.ready
                    ? 'Q · Ready'
                    : `${Math.round(chargePct * 100)}%`}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}

function TowerPanel({
  tower,
  credits,
  onClose,
  onUpgrade,
  onSell,
  onTarget,
}: {
  tower: SelectedTowerView;
  credits: number;
  onClose: () => void;
  onUpgrade: (branch: 'A' | 'B') => void;
  onSell: () => void;
  onTarget: (mode: TargetMode) => void;
}) {
  const def = TOWERS[tower.type];
  const s = tower.stats;
  const dps = s.damage * s.fireRate * s.shots;
  const hint = TARGET_MODES.find((m) => m.id === tower.targetMode)?.hint ?? '';
  const showBars = [
    { label: 'Damage', value: s.damage.toFixed(0), pct: Math.min(1, s.damage / 100) },
    { label: 'Attack speed', value: `${s.fireRate.toFixed(2)}/s`, pct: Math.min(1, s.fireRate / 2.5) },
    { label: 'Range', value: `${s.range.toFixed(1)} tiles`, pct: Math.min(1, s.range / 5.2) },
    { label: 'DPS', value: dps.toFixed(0), pct: Math.min(1, dps / 120) },
  ];
  const special = (() => {
    switch (tower.type) {
      case 'ranger':
        return `Marks for ${s.markDuration.toFixed(1)}s (+${Math.round(s.mark * 100)}% damage taken)${s.armorPierce > 0 ? ` · ${Math.round(s.armorPierce * 100)}% armour piercing` : ''}`;
      case 'bombard':
        return `${s.aoe.toFixed(2)} tile blast${s.cluster > 0 ? ` · ${s.cluster} cluster charges` : ''}${s.armorPierce > 0 ? ` · ${Math.round(s.armorPierce * 100)}% piercing` : ''}`;
      case 'frostwell':
        return `Chill ${Math.round(s.slowFactor * 100)}% for ${s.slowDuration.toFixed(1)}s${s.shardInterval > 0 ? ` · shards every ${s.shardInterval.toFixed(2)}s` : ''}`;
      case 'stormcoil':
        return `Chains to ${s.chain} extra foes · ${s.chainRange.toFixed(1)} tile reach`;
      default:
        return '';
    }
  })();

  return (
    <aside className="tower-panel panel ornate" aria-label={`${tower.name} details`}>
      <header className="tp-head">
        <div>
          <span className="eyebrow">{def.role}</span>
          <h2>{tower.name}</h2>
        </div>
        <button className="icon-btn small" onClick={onClose} aria-label="Close tower panel">
          <Icon name="close" size={16} />
        </button>
      </header>

      <div className="tp-level">
        <span>Level {tower.level}</span>
        <div className="level-pips" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < tower.tier ? 'on' : ''} />
          ))}
        </div>
        {tower.branchName && <span className="branch-tag">{tower.branchName}</span>}
      </div>

      <div className="tp-stats">
        {showBars.map((row) => (
          <div className="stat-row" key={row.label}>
            <span className="stat-row-label">{row.label}</span>
            <span className="stat-bar" aria-hidden="true">
              <i style={{ width: `${row.pct * 100}%` }} />
            </span>
            <span className="stat-row-value">{row.value}</span>
          </div>
        ))}
      </div>
      <p className="tp-special">{special}</p>

      <div className="tp-target">
        <label htmlFor={`target-${tower.uid}`}>
          <Icon name="target" size={15} /> Targeting
        </label>
        <select id={`target-${tower.uid}`} value={tower.targetMode} onChange={(e) => onTarget(e.target.value as TargetMode)}>
          {TARGET_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <span className="target-hint">{hint}</span>
      </div>

      <div className="tp-upgrades">
        {tower.upgrades.map((u) => (
          <div className="upgrade-card" key={u.branch}>
            <div className="upgrade-copy">
              <div className="upgrade-top">
                <span className="eyebrow">{u.branchName}</span>
                <span className="upgrade-dps" title="Damage per second: now, then after this upgrade">
                  DPS {u.dps} <Icon name="chevronRight" size={10} /> <strong>{u.nextDps}</strong>
                </span>
              </div>
              <h3>{u.title}</h3>
              <p>{u.description}</p>
            </div>
            <button
              className="btn btn-small btn-upgrade"
              onClick={() => onUpgrade(u.branch)}
              disabled={credits < u.cost}
              aria-label={`Upgrade ${u.branchName} to ${u.title} for ${u.cost} credits`}
            >
              Upgrade
              <span className="cost">
                <Icon name="coin" size={12} />
                {u.cost}
              </span>
            </button>
          </div>
        ))}
        {tower.maxed && <p className="tp-maxed">Fully specialized — this tower has reached its peak.</p>}
      </div>

      <p className="tp-synergy">
        <Icon name="wave" size={15} />
        {def.synergy}
      </p>

      <div className="tp-footer">
        <button className="btn btn-sell" onClick={onSell} aria-label={`Sell tower for ${tower.sellValue} credits`}>
          <Icon name="sell" size={15} />
          Sell
          <span className="cost">
            <Icon name="coin" size={12} />
            {tower.sellValue}
          </span>
        </button>
        <span className="invested">Invested {tower.invested}</span>
      </div>
    </aside>
  );
}

function PauseOverlay({
  settings,
  boons,
  onSettingsChange,
  onResume,
  onRestart,
  onMenu,
  onHelp,
  onFullscreen,
}: {
  settings: SaveData['settings'];
  boons: string[];
  onSettingsChange: (settings: SaveData['settings']) => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onHelp: () => void;
  onFullscreen: () => void;
}) {
  return (
    <div className="overlay pause-overlay">
      <div className="pause-panel panel ornate" role="dialog" aria-modal="true" aria-label="Game paused">
        <span className="eyebrow">The rift waits</span>
        <h2 className="overlay-title">Paused</h2>
        {boons.length > 0 && (
          <div className="pause-boons">
            <span className="eyebrow">Rift boons</span>
            <div className="pause-boon-list">
              {boons.map((id, i) => {
                const def = BOONS_BY_ID[id];
                return def ? (
                  <span key={`${id}-${i}`} className={`pause-boon rarity-${def.rarity}`} title={def.blurb}>
                    <Icon name={def.icon} size={13} />
                    {def.name}
                  </span>
                ) : null;
              })}
            </div>
          </div>
        )}
        <div className="pause-actions">
          <button className="btn btn-primary" onClick={onResume}>
            Resume
          </button>
          <button className="btn" onClick={onRestart}>
            Restart
          </button>
          <button className="btn btn-ghost" onClick={onMenu}>
            Return to menu
          </button>
          <div className="pause-utility">
            <button className="btn btn-small" onClick={onHelp}>
              <Icon name="book" size={15} /> How to play
            </button>
            <button className="btn btn-small" onClick={onFullscreen}>
              <Icon name="fullscreen" size={15} /> Full screen
            </button>
          </div>
        </div>
        <div className="settings-block">
          <label className="volume-row">
            <span>
              <Icon name="music" size={16} /> Music
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.music}
              onChange={(e) => onSettingsChange({ ...settings, music: Number(e.target.value) })}
            />
            <em>{Math.round(settings.music * 100)}%</em>
          </label>
          <label className="volume-row">
            <span>
              <Icon name="sound" size={16} /> Effects
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfx}
              onChange={(e) => onSettingsChange({ ...settings, sfx: Number(e.target.value) })}
            />
            <em>{Math.round(settings.sfx * 100)}%</em>
          </label>
        </div>
        <p className="controls-hint">
          1–4 build · Q pulse · U upgrade · S sell · H help · Space pause · F full screen · Drag to pan
        </p>
      </div>
    </div>
  );
}

export default GameView;
