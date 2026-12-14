import { useCallback, useEffect, useRef, useState } from 'react';
import { ENEMIES, MAX_TIER, TARGET_MODES, TOWERS, TOWER_ORDER, type MapDef, type TargetMode, type TowerId } from '../game/config';
import { Game, type GameSnapshot, type MatchResult, type SelectedTowerView } from '../game/sim';
import { matchOptions, type SaveData } from '../game/save';
import { Renderer } from '../game/render/renderer';
import { AudioEngine } from '../game/audio';
import { EnemyIcon, TowerIcon } from './CanvasArt';
import { Icon } from './icons';
import { ResultsOverlay } from './Menus';

interface GameViewProps {
  map: MapDef;
  save: SaveData;
  audio: AudioEngine;
  onExit: () => void;
  onRetry: () => void;
  onContinue: (nextMapId?: string) => void;
  onResult: (result: MatchResult) => void;
  onSettingsChange: (settings: SaveData['settings']) => void;
}

export function GameView({ map, save, audio, onExit, onRetry, onContinue, onResult, onSettingsChange }: GameViewProps) {
  const gameRef = useRef<Game | null>(null);
  if (gameRef.current === null) gameRef.current = new Game(map, matchOptions(save));
  const game = gameRef.current;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const resultSent = useRef(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const [snap, setSnap] = useState<GameSnapshot>(() => game.snapshot());
  const [fullscreen, setFullscreen] = useState(false);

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
    const loop = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, (time - last) / 1000));
      last = time;
      game.update(dt);
      renderer.frame(dt);
      const sounds = game.drainAudio();
      for (const sound of sounds) audio.play(sound);
      if ((game.phase === 'won' || game.phase === 'lost') && !resultSent.current) {
        resultSent.current = true;
        if (game.result) onResultRef.current(game.result);
        audio.setIntensity(0);
        setSnap(game.snapshot());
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
  }, [game, audio]);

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
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
    audio.play('click');
  }, [audio]);

  const startWave = useCallback(() => {
    game.startWave(true);
    refresh();
  }, [game, refresh]);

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
      if (key === ' ' || key === 'p') {
        event.preventDefault();
        togglePause();
      } else if (key === 'escape') {
        if (game.paused) {
          game.togglePause();
          refresh();
        } else {
          cancelModes();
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
  }, [cancelModes, game, refresh, selectBuild, toggleFullscreen, togglePause]);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    audio.unlock();
    const renderer = rendererRef.current;
    if (!renderer) return;
    const tile = renderer.toTile(event.clientX, event.clientY);
    renderer.setPointer(event.clientX, event.clientY, true);
    game.tapAt(tile.x, tile.y);
    refresh();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const renderer = rendererRef.current;
    if (renderer) renderer.setPointer(event.clientX, event.clientY, true);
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
        onFullscreen={toggleFullscreen}
      />

      {snap.boss && <BossBar boss={snap.boss} />}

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

      <div className="wave-preview panel">
        <div className="wave-preview-head">
          <span className="eyebrow">{snap.nextWave ? 'Next wave' : 'Final stand'}</span>
          {snap.nextWave && <span className="wave-preview-name">{snap.nextWave.name}</span>}
        </div>
        {snap.nextWave ? (
          <div className="enemy-chips">
            {snap.nextWave.groups.map((g) => (
              <span className={`enemy-chip${g.type === 'boss' ? ' boss' : ''}`} key={g.type} title={ENEMIES[g.type].name}>
                <EnemyIcon type={g.type} className="enemy-chip-icon" />
                <span className="enemy-chip-count">{g.count}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="wave-preview-empty">The rift is silent.</p>
        )}
      </div>

      <div className="notices" role="status" aria-live="polite">
        {snap.notices
          .slice(-3)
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
              <span className="eyebrow">Calm before the storm</span>
              <div className="wave-control-row">
                <div>
                  <strong>Wave {Math.min(snap.maxWaves, snap.wave + 1)}</strong>
                  <span className="wave-control-sub">
                    {snap.autoStart
                      ? snap.prepRemaining > 0
                        ? `Auto-start in ${Math.ceil(snap.prepRemaining)}s`
                        : 'Starting…'
                      : 'Ready when you are'}
                  </span>
                </div>
                <button className="btn btn-primary btn-start" onClick={startWave} disabled={snap.prepRemaining <= 0 && snap.autoStart}>
                  Start wave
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
              <span className="eyebrow">{snap.phase === 'wave' ? 'Wave in progress' : 'Battle'}</span>
              <div className="wave-control-row">
                <div>
                  <strong>Wave {snap.wave} of {snap.maxWaves}</strong>
                  <span className="wave-control-sub">{snap.queuedEnemies} enemies remaining</span>
                </div>
                <span className="live-dot" aria-label="Wave live" />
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

      {snap.paused && !endPhase && (
        <PauseOverlay
          settings={save.settings}
          onSettingsChange={onSettingsChange}
          onResume={togglePause}
          onRestart={onRetry}
          onMenu={onExit}
        />
      )}

      {endPhase && snap.result && (
        <ResultsOverlay
          result={snap.result}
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
  onFullscreen,
}: {
  snap: GameSnapshot;
  fullscreen: boolean;
  onPause: () => void;
  onOpenMenu: () => void;
  onSpeed: (speed: number) => void;
  onFullscreen: () => void;
}) {
  const displayWave = Math.min(snap.maxWaves, snap.waveActive ? snap.wave : snap.wave + 1);
  const corePct = Math.max(0, (snap.coreHp / snap.coreMax) * 100);
  return (
    <div className="hud-top">
      <div className="hud-chip core-chip" title="Core integrity">
        <Icon name="heart" size={20} />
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
        <Icon name="coin" size={20} />
        <div className="hud-chip-text">
          <span className="hud-value">{snap.credits}</span>
          <span className="hud-label">Credits</span>
        </div>
      </div>

      <div className="wave-chip" title="Wave">
        <span className="wave-chip-label">{snap.waveActive ? 'Wave' : 'Next'}</span>
        <strong>{displayWave}</strong>
        <em>/{snap.maxWaves}</em>
      </div>

      <div className="hud-actions">
        <div className="speed-group" role="group" aria-label="Game speed">
          <button className={snap.speed === 1 ? 'active' : ''} onClick={() => onSpeed(1)} aria-pressed={snap.speed === 1}>
            1×
          </button>
          <button className={snap.speed === 2 ? 'active' : ''} onClick={() => onSpeed(2)} aria-pressed={snap.speed === 2}>
            2×
          </button>
        </div>
        <button className="icon-btn" onClick={onPause} aria-label={snap.paused ? 'Resume game' : 'Pause game'}>
          <Icon name={snap.paused ? 'play' : 'pause'} />
        </button>
        <button className="icon-btn" onClick={onFullscreen} aria-label="Toggle fullscreen">
          <Icon name="fullscreen" />
        </button>
        <button className="icon-btn" onClick={onOpenMenu} aria-label="Open menu">
          <Icon name="menu" />
        </button>
      </div>
      <span className="sr-only">{fullscreen ? 'Fullscreen active' : 'Windowed'}</span>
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
          title="Core Pulse: slow every enemy in a chosen area. Charge it by defeating enemies, then use it during a wave."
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
                  ? 'Wave only'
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
              <span className="eyebrow">{u.branchName}</span>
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
  onSettingsChange,
  onResume,
  onRestart,
  onMenu,
}: {
  settings: SaveData['settings'];
  onSettingsChange: (settings: SaveData['settings']) => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
}) {
  return (
    <div className="overlay pause-overlay">
      <div className="pause-panel panel ornate" role="dialog" aria-modal="true" aria-label="Game paused">
        <span className="eyebrow">The rift waits</span>
        <h2 className="overlay-title">Paused</h2>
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
        <p className="controls-hint">1–4 build · Q Core Pulse · Space pause · F fullscreen · Esc cancel</p>
      </div>
    </div>
  );
}

export default GameView;
