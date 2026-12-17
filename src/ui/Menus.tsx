import { useEffect, useState, type ReactNode } from 'react';
import { ACHIEVEMENTS, ATTUNEMENTS, type AchievementDef, type SaveData, type StoredRun } from '../game/save';
import type { MatchResult } from '../game/sim';
import { MAPS, getMap } from '../game/maps';
import type { AudioEngine } from '../game/audio';
import { MapPreview, TowerIcon } from './CanvasArt';
import { Icon } from './icons';
import { TOWERS, TOWER_ORDER } from '../game/config';
import { HowToPlayContent } from './HowToPlay';

const DIFFICULTY_LABEL = ['', 'Gentle', 'Brisk', 'Harsh', 'Brutal'];

function useFullscreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  return { full, toggle };
}

function FullscreenButton({ compact = false }: { compact?: boolean }) {
  const { full, toggle } = useFullscreen();
  return (
    <button
      className={`icon-btn${compact ? ' small' : ''}`}
      onClick={toggle}
      aria-label={full ? 'Leave full screen' : 'Enter full screen'}
      title={full ? 'Leave full screen (F)' : 'Full screen (F)'}
    >
      <Icon name="fullscreen" size={compact ? 15 : 17} />
    </button>
  );
}

function DifficultyPips({ value }: { value: number }) {
  return (
    <span className="difficulty-pips" aria-label={`Difficulty ${value} of 4`}>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={i <= value ? 'on' : ''} aria-hidden="true" />
      ))}
    </span>
  );
}

function Stars({ count, muted = false }: { count: number; muted?: boolean }) {
  return (
    <span className={`stars${muted ? ' muted' : ''}`} aria-label={`${count} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <Icon key={i} name="star" size={16} className={i <= count ? 'star-on' : 'star-off'} />
      ))}
    </span>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn btn-ghost btn-back" onClick={onClick}>
      <Icon name="back" size={16} />
      Back
    </button>
  );
}

function SubScreen({
  map,
  eyebrow,
  title,
  save,
  onBack,
  children,
  wide = false,
}: {
  map: ReturnType<typeof getMap>;
  eyebrow: string;
  title: string;
  save: SaveData;
  onBack: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`screen sub-screen${wide ? ' wide' : ''}`}>
      <div className="screen-backdrop">
        <MapPreview map={map} />
      </div>
      <div className="backdrop-shade strong" />
      <div className="sub-scroll">
        <header className="screen-head">
          <BackButton onClick={onBack} />
          <div className="screen-head-title">
            <span className="eyebrow">{eyebrow}</span>
            <h1>{title}</h1>
          </div>
          <div className="shard-balance compact" title="Rift Shards">
            <Icon name="shard" size={16} />
            <strong>{save.shards}</strong>
            <span>Rift Shards</span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export function MainMenu({
  save,
  map,
  audio,
  syncLinked,
  activeRun,
  onResume,
  onPlay,
  onMaps,
  onCollection,
  onSync,
  onHowTo,
  onSettings,
}: {
  save: SaveData;
  map: ReturnType<typeof getMap>;
  audio: AudioEngine;
  syncLinked: boolean;
  activeRun: StoredRun | null;
  onResume: () => void;
  onPlay: () => void;
  onMaps: () => void;
  onCollection: () => void;
  onSync: () => void;
  onHowTo: () => void;
  onSettings: () => void;
}) {
  const best = save.best[map.id];
  const runMap = activeRun ? getMap(activeRun.mapId) : null;
  return (
    <div className={`screen menu-screen${activeRun ? ' has-run' : ''}`}>
      <div className="screen-backdrop menu-backdrop">
        <MapPreview map={map} />
      </div>
      <div className="backdrop-shade" />
      <div className="menu-glow" aria-hidden="true" />

      <header className="menu-topbar">
        <div className="brand-mark">
          <Icon name="shard" size={14} />
          <span>RIFTLINE</span>
        </div>
        <div className="topbar-actions">
          <FullscreenButton compact />
          <div className="shard-balance" title="Rift Shards">
            <Icon name="shard" size={16} />
            <strong>{save.shards}</strong>
            <span>Rift Shards</span>
          </div>
        </div>
      </header>

      <main className="menu-panel ornate">
        <div className="menu-crest" aria-hidden="true">
          <span className="crest-line" />
          <span className="crest-diamond" />
          <span className="crest-line" />
        </div>
        <h1 className="game-title">RIFTLINE</h1>
        <p className="game-tagline">The rifts are open. Hold the line.</p>

        <nav className="menu-buttons" aria-label="Main menu">
          {activeRun && runMap ? (
            <button
              className="btn btn-primary btn-menu btn-menu-resume"
              onClick={() => {
                audio.play('click');
                onResume();
              }}
            >
              <Icon name="play" size={17} />
              <span className="menu-resume-copy">
                <strong>Resume battle</strong>
                <em>
                  {runMap.name} · Day {activeRun.summary.day} of 12 · Core {activeRun.summary.coreHp}/{activeRun.summary.coreMax}
                </em>
              </span>
            </button>
          ) : (
            <button
              className="btn btn-primary btn-menu"
              onClick={() => {
                audio.play('click');
                onPlay();
              }}
            >
              <Icon name="play" size={17} />
              Play
            </button>
          )}
          {activeRun && (
            <button
              className="btn btn-menu btn-menu-newrun"
              onClick={() => {
                if (!window.confirm('Start a new run? Your saved battle will be discarded.')) return;
                audio.play('click');
                onPlay();
              }}
            >
              <Icon name="sword" size={17} />
              New run
            </button>
          )}
          <button
            className="btn btn-menu"
            onClick={() => {
              audio.play('click');
              onMaps();
            }}
          >
            <Icon name="map" size={17} />
            Maps
          </button>
          <button
            className="btn btn-menu"
            onClick={() => {
              audio.play('click');
              onCollection();
            }}
          >
            <Icon name="sword" size={17} />
            Tower collection
          </button>
          <button
            className={`btn btn-menu${syncLinked ? ' is-linked' : ''}`}
            onClick={() => {
              audio.play('click');
              onSync();
            }}
          >
            <Icon name="cloud" size={17} />
            Save &amp; sync
          </button>
          <button
            className="btn btn-menu"
            onClick={() => {
              audio.play('click');
              onHowTo();
            }}
          >
            <Icon name="book" size={17} />
            How to play
          </button>
          <button
            className="btn btn-menu"
            onClick={() => {
              audio.play('click');
              onSettings();
            }}
          >
            <Icon name="gear" size={17} />
            Settings
          </button>
        </nav>

        <div className="menu-battlefield">
          <div className="menu-bf-text">
            <span className="eyebrow">Battlefield</span>
            <strong>{map.name}</strong>
            <span className="menu-bf-meta">
              <DifficultyPips value={map.difficulty} /> {DIFFICULTY_LABEL[map.difficulty]}
            </span>
          </div>
          <div className="menu-bf-best">
            {best ? (
              <>
                <Stars count={best.stars} />
                <span>{best.victory ? 'Cleared' : `Best day ${best.bestWave}`}</span>
              </>
            ) : (
              <span className="muted">Not yet defended</span>
            )}
          </div>
        </div>
      </main>

      <footer className="menu-footer">
        <span>v1.0.0</span>
        <span className="footer-sep" aria-hidden="true">◆</span>
        <span>{save.totals.victories} victories · {save.totals.runs} deployments</span>
        <span className="footer-sep" aria-hidden="true">◆</span>
        <span>Original game · all art drawn in canvas</span>
      </footer>
    </div>
  );
}

export function MapsScreen({
  save,
  selectedId,
  onSelect,
  onDeploy,
  onBack,
}: {
  save: SaveData;
  selectedId: string;
  onSelect: (id: string) => void;
  onDeploy: (id: string) => void;
  onBack: () => void;
}) {
  const selected = getMap(selectedId);
  return (
    <SubScreen
      map={selected}
      eyebrow="The world map"
      title="Maps"
      save={save}
      onBack={onBack}
      wide
    >
      <p className="screen-lede">
        Four rifts, four battlefields. Each one changes the road, the cover and the creatures that come through.
      </p>
      <div className="maps-grid">
        {MAPS.map((m) => {
          const best = save.best[m.id];
          const active = m.id === selectedId;
          return (
            <article
              key={m.id}
              className={`map-card panel${active ? ' selected' : ''}`}
              onClick={() => onSelect(m.id)}
            >
              <div className="map-art">
                <MapPreview map={m} />
                <span className="map-art-badge">
                  <Icon name="wave" size={13} /> {m.biome}
                </span>
              </div>
              <div className="map-copy">
                <div className="map-title-row">
                  <h2>{m.name}</h2>
                  <DifficultyPips value={m.difficulty} />
                </div>
                <p>{m.blurb}</p>
                <div className="map-meta">
                  <span>{m.waves.length} days</span>
                  <span>{m.pads.length} build pads</span>
                  <span>{best ? (best.victory ? 'Cleared' : `Best day ${best.bestWave}`) : 'New ground'}</span>
                  <Stars count={best?.stars ?? 0} muted={!best} />
                </div>
              </div>
              <div className="map-footer">
                <span className="map-diff-label">
                  {DIFFICULTY_LABEL[m.difficulty]} · enemy threat ×{m.hpMod.toFixed(2)}
                </span>
                <button
                  className={`btn btn-small${active ? ' btn-primary' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect(m.id);
                    onDeploy(m.id);
                  }}
                >
                  Deploy
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </SubScreen>
  );
}

export function CollectionScreen({
  save,
  notice,
  onBuy,
  onBack,
}: {
  save: SaveData;
  notice?: string | null;
  onBuy: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <SubScreen map={getMap('enchanted-forest')} eyebrow="The armory" title="Tower collection" save={save} onBack={onBack} wide>
      <p className="screen-lede">
        Four foundations, two specialisations each. Commit to a branch to shape how a tower fights, then spend shards
        and fill the Warden&apos;s log.
      </p>
      {notice && (
        <div className="collection-notice" role="status">
          <Icon name="trophy" size={15} />
          <span>{notice}</span>
        </div>
      )}
      <div className="collection-grid">
        {TOWER_ORDER.map((id) => {
          const def = TOWERS[id];
          return (
            <article className="collection-card panel" key={id}>
              <div className="collection-art">
                <TowerIcon type={id} className="collection-tower" />
              </div>
              <div className="collection-copy">
                <span className="eyebrow">{def.role}</span>
                <h2>{def.name}</h2>
                <p className="collection-blurb">{def.blurb}</p>
                <div className="collection-cost">
                  <Icon name="coin" size={14} />
                  {def.cost} credits
                  <span className="collection-unlocked">
                    <Icon name="check" size={13} /> Available
                  </span>
                </div>
                <div className="branch-list">
                  {def.branches.map((b) => (
                    <div className="branch-row" key={b.id}>
                      <div>
                        <strong>{b.name}</strong>
                        <em>{b.tagline}</em>
                      </div>
                      <div className="branch-tier-dots" aria-hidden="true">
                        {[0, 1, 2].map((i) => (
                          <span key={i} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="collection-synergy">
                  <Icon name="pulse" size={14} /> {def.synergy}
                </p>
              </div>
            </article>
          );
        })}
      </div>

      <section className="attunements">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Permanent upgrades</span>
            <h2>Rift attunements</h2>
          </div>
          <p>Spend Rift Shards on lasting perks. None of them add raw damage.</p>
        </div>
        <div className="attunement-grid">
          {ATTUNEMENTS.map((a) => {
            const owned = save.attunements.includes(a.id);
            const canBuy = save.shards >= a.cost;
            return (
              <article className={`attunement-card panel${owned ? ' owned' : ''}`} key={a.id}>
                <div className="attunement-head">
                  <span className="attunement-icon">
                    <Icon name={a.icon} size={20} />
                  </span>
                  {owned ? (
                    <span className="owned-tag">
                      <Icon name="check" size={13} /> Attuned
                    </span>
                  ) : (
                    <button className="btn btn-small" disabled={!canBuy} onClick={() => onBuy(a.id)}>
                      <Icon name="shard" size={13} />
                      {a.cost}
                    </button>
                  )}
                </div>
                <h3>{a.name}</h3>
                <p>{a.description}</p>
                {!owned && !canBuy && <span className="attunement-locked">Need {a.cost - save.shards} more shards</span>}
              </article>
            );
          })}
        </div>
      </section>

      <section className="log-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Trophies</span>
            <h2>Warden&apos;s log</h2>
          </div>
          <p>
            {save.achievements.length} of {ACHIEVEMENTS.length} earned. Each one pays Rift Shards.
          </p>
        </div>
        <div className="log-grid">
          {ACHIEVEMENTS.map((a) => {
            const unlocked = save.achievements.includes(a.id);
            const { value, target } = a.goal(save);
            const shown = Math.min(value, target);
            const pct = unlocked ? 100 : Math.max(0, Math.min(100, Math.round((value / target) * 100)));
            return (
              <article className={`log-card panel${unlocked ? ' unlocked' : ''}`} key={a.id}>
                <div className="log-head">
                  <span className="log-icon">
                    <Icon name={a.icon} size={18} />
                  </span>
                  {unlocked ? (
                    <span className="log-earned">
                      <Icon name="check" size={12} /> Earned
                    </span>
                  ) : (
                    <span className="log-reward">
                      <Icon name="shard" size={12} /> +{a.reward}
                    </span>
                  )}
                </div>
                <h3>{a.name}</h3>
                <p>{a.blurb}</p>
                <div
                  className="log-progress"
                  role="progressbar"
                  aria-label={`${a.name} progress`}
                  aria-valuemin={0}
                  aria-valuemax={target}
                  aria-valuenow={shown}
                >
                  <span aria-hidden="true">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                  <em>
                    {shown} / {target}
                  </em>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </SubScreen>
  );
}

export function HowToPlayScreen({ save, onBack }: { save: SaveData; onBack: () => void }) {
  return (
    <SubScreen
      map={getMap('enchanted-forest')}
      eyebrow="Field manual"
      title="How to play"
      save={save}
      onBack={onBack}
      wide
    >
      <HowToPlayContent />
    </SubScreen>
  );
}

export function SettingsScreen({
  save,
  audio,
  syncKey,
  onOpenSync,
  onChange,
  onReset,
  onBack,
}: {
  save: SaveData;
  audio: AudioEngine;
  syncKey: string | null;
  onOpenSync: () => void;
  onChange: (settings: SaveData['settings']) => void;
  onReset: () => void;
  onBack: () => void;
}) {
  return (
    <SubScreen map={getMap('enchanted-forest')} eyebrow="Preferences" title="Settings" save={save} onBack={onBack}>
      <div className="settings-layout">
        <section className="settings-card panel ornate">
          <h2 className="settings-title">
            <Icon name="cloud" size={18} /> Progress &amp; sync
          </h2>
          <p className="settings-note">
            {syncKey
              ? 'Linked with a Rift Key. Progress saves on this device and syncs with your other browsers automatically.'
              : 'Saved on this device in two places. To share progress with another browser or your home-screen app, link them with a Rift Key.'}
          </p>
          <div className="settings-row">
            <span>{syncKey ? 'Rift Key linked' : 'Not linked yet'}</span>
            <button className="btn btn-small" onClick={onOpenSync}>
              <Icon name="cloud" size={14} />
              {syncKey ? 'Manage sync' : 'Set up sync'}
            </button>
          </div>
        </section>

        <section className="settings-card panel ornate">
          <h2 className="settings-title">
            <Icon name="sound" size={18} /> Audio
          </h2>
          <label className="volume-row">
            <span>
              <Icon name="music" size={16} /> Music
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={save.settings.music}
              onChange={(e) => onChange({ ...save.settings, music: Number(e.target.value) })}
            />
            <em>{Math.round(save.settings.music * 100)}%</em>
          </label>
          <label className="volume-row">
            <span>
              <Icon name="sound" size={16} /> Sound effects
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={save.settings.sfx}
              onChange={(e) => onChange({ ...save.settings, sfx: Number(e.target.value) })}
            />
            <em>{Math.round(save.settings.sfx * 100)}%</em>
          </label>
          <button className="btn btn-small" onClick={() => audio.play('upgrade')}>
            Test sound
          </button>
          <p className="settings-note">Music and effects use the same mix in battle.</p>
        </section>

        <section className="settings-card panel ornate">
          <h2 className="settings-title">
            <Icon name="fullscreen" size={18} /> Display
          </h2>
          <p className="settings-note">
            RIFTLINE keeps a 9:16 portrait frame on every screen, so a phone and a desktop show the same battlefield.
          </p>
          <div className="settings-row">
            <span>Full screen</span>
            <FullscreenButton />
          </div>
          <p className="settings-note">
            In battle you can drag to pan the map, use the mouse wheel or a pinch to zoom, and press F for full
            screen.
          </p>
          <div className="settings-toggles">
            <label className="settings-check">
              <input
                type="checkbox"
                checked={save.settings.screenShake}
                onChange={(e) => onChange({ ...save.settings, screenShake: e.target.checked })}
              />
              <span>
                <strong>Screen shake</strong>
                <em>Shake the camera when shells land and the core is hit.</em>
              </span>
            </label>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={save.settings.haptics}
                onChange={(e) => onChange({ ...save.settings, haptics: e.target.checked })}
              />
              <span>
                <strong>Vibration</strong>
                <em>Short buzz on core hits and boss moments. Android only.</em>
              </span>
            </label>
          </div>
        </section>

        <section className="settings-card panel ornate">
          <h2 className="settings-title">
            <Icon name="info" size={18} /> How to hold the line
          </h2>
          <ul className="help-list">
            <li>
              <strong>Build</strong> — pick a tower, then a stone pad. Range circles show reach before you spend.
            </li>
            <li>
              <strong>Specialise</strong> — each tower commits to one of two branches. Upgrades are permanent for the run.
            </li>
            <li>
              <strong>Resonate</strong> — Frostwell chills enemies so Stormcoil chains farther and Bombard hits harder. Ranger marks make Bombard shells tear armour.
            </li>
            <li>
              <strong>Core Pulse</strong> — kills charge the core. Press Q when full, then click an area to slow everything inside.
            </li>
            <li>
              <strong>Rift Fury</strong> — kills in quick succession build a streak. Every sixth kill in one streak pays bonus credits.
            </li>
            <li>
              <strong>Early start</strong> — beginning a day before its dawn countdown ends pays a credit bonus.
            </li>
            <li>
              <strong>Day and night</strong> — every day starts bright and ends under stars. Enemies grow faster as the light fades, up to +22% at full night. Start each day fresh at dawn.
            </li>
            <li>
              <strong>Rift Boons</strong> — at each dawn, pick one free blessing. Dawn waits while you choose. Boons bend the whole run: damage, credits, range, even a lantern that cancels the night rush.
            </li>
            <li>
              <strong>Supply caches</strong> — glowing crates drop beside the road during the day. Tap one before its ring runs out for credits, pulse charge or core repair.
            </li>
            <li>
              <strong>Camera</strong> — drag the battlefield to pan, scroll or pinch to zoom, tap the minimap to jump, and use the map button to fit it all.
            </li>
            <li>
              <strong>Day intel</strong> — tap the Next day card for the exact health, armour, speed and reward of every enemy in the coming day.
            </li>
            <li>
              <strong>Resume a battle</strong> — the fight saves on this device as you play. Leave through the pause menu and choose Resume battle on the main menu later.
            </li>
            <li>
              <strong>Link your browsers</strong> — open Save &amp; sync, create a Rift Key, and enter the same key on your other browser or home-screen app. Progress then stays together everywhere.
            </li>
          </ul>
          <p className="help-keys">1–4 build · Q pulse · U upgrade · S sell · H help · Space pause · F full screen · Esc cancel</p>
        </section>

        <section className="settings-card panel ornate">
          <h2 className="settings-title">
            <Icon name="trophy" size={18} /> Career
          </h2>
          <div className="career-grid">
            <div>
              <strong>{save.totals.victories}</strong>
              <span>Victories</span>
            </div>
            <div>
              <strong>{save.totals.runs}</strong>
              <span>Deployments</span>
            </div>
            <div>
              <strong>{save.totals.kills}</strong>
              <span>Rift creatures slain</span>
            </div>
            <div>
              <strong>{save.shards}</strong>
              <span>Rift Shards</span>
            </div>
          </div>
          <div className="settings-danger">
            <div>
              <strong>Reset progression</strong>
              <p>Erases shards, attunements, best records and trophies. Settings stay. This cannot be undone.</p>
            </div>
            <button className="btn btn-small btn-danger" onClick={onReset}>
              Reset
            </button>
          </div>
        </section>
      </div>
      <p className="settings-footnote">
        Progress is stored on this device and backed up in the browser. Link browsers with a Rift Key to share one
        save. No account is needed.
      </p>
    </SubScreen>
  );
}

export function ResultsOverlay({
  result,
  unlocked = [],
  nextMapName = null,
  onContinue,
  onRetry,
  onMenu,
}: {
  result: MatchResult;
  unlocked?: AchievementDef[];
  nextMapName?: string | null;
  onContinue: () => void;
  onRetry: () => void;
  onMenu: () => void;
}) {
  const victory = result.victory;
  return (
    <div className="overlay results-overlay">
      <div className={`result-panel panel ornate ${victory ? 'victory' : 'defeat'}`} role="dialog" aria-modal="true" aria-label={victory ? 'Victory' : 'Defeat'}>
        <div className="result-ribbon" aria-hidden="true">
          {victory ? <Icon name="trophy" size={26} /> : <Icon name="skull" size={26} />}
        </div>
        <span className="eyebrow">{result.mapName}</span>
        <h1 className="overlay-title">{victory ? 'Victory!' : 'Defeat'}</h1>
        <p className="result-sub">
          {victory ? 'The Rift Guardian is broken and the core still burns.' : 'The core has fallen. The rift pours through.'}
        </p>

        <div className="result-stars">
          <Stars count={victory ? result.stars : 0} muted={!victory} />
        </div>

        <div className="result-stats">
          <div className="result-row">
            <span>
              <Icon name="sun" size={16} /> {victory ? 'Days held' : 'Days survived'}
            </span>
            <strong>
              {result.waves}
              {victory ? ` / ${12}` : ''}
            </strong>
          </div>
          <div className="result-row">
            <span>
              <Icon name="skull" size={16} /> Enemies defeated
            </span>
            <strong>{result.kills}</strong>
          </div>
          <div className="result-row">
            <span>
              <Icon name="coin" size={16} /> Credits earned
            </span>
            <strong>{result.creditsEarned.toLocaleString()}</strong>
          </div>
          <div className="result-row shards-row">
            <span>
              <Icon name="shard" size={16} /> Rift Shards earned
            </span>
            <strong>{victory ? `+${result.shards}` : '0'}</strong>
          </div>
        </div>

        <div className="result-highlights" aria-label="Run highlights">
          <span>
            <Icon name="flame" size={13} /> Best fury ×{result.furyBest}
          </span>
          <span>
            <Icon name="heart" size={13} /> {result.boons.length} {result.boons.length === 1 ? 'boon' : 'boons'}
          </span>
          <span>
            <Icon name="coin" size={13} /> {result.caches} {result.caches === 1 ? 'cache' : 'caches'}
          </span>
        </div>

        {unlocked.length > 0 && (
          <div className="result-unlocks" role="status">
            <span className="eyebrow">Warden&apos;s log unlocked</span>
            {unlocked.map((a) => (
              <div className="result-unlock" key={a.id}>
                <Icon name={a.icon} size={15} />
                <strong>{a.name}</strong>
                <em>+{a.reward} shards</em>
              </div>
            ))}
          </div>
        )}

        <div className="result-actions">
          {victory ? (
            nextMapName ? (
              <>
                <button className="btn btn-primary" onClick={onContinue}>
                  Next map: {nextMapName}
                </button>
                <button className="btn btn-ghost" onClick={onMenu}>
                  Return to menu
                </button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={onMenu}>
                Return to menu
              </button>
            )
          ) : (
            <>
              <button className="btn btn-primary" onClick={onRetry}>
                Retry
              </button>
              <button className="btn btn-ghost" onClick={onMenu}>
                Return to menu
              </button>
            </>
          )}
        </div>
        <p className="result-note">
          Resonance procs: {result.resonance} · Towers built: {result.towers} · Time {formatTime(result.duration)}
        </p>
      </div>
    </div>
  );
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
