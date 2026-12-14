import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GameView } from './ui/GameView';
import { CollectionScreen, HowToPlayScreen, MainMenu, MapsScreen, SettingsScreen } from './ui/Menus';
import { AudioEngine } from './game/audio';
import {
  applyResult,
  buyAttunement,
  defaultSave,
  loadSave,
  persistSave,
  type SaveData,
} from './game/save';
import { MAPS, getMap } from './game/maps';
import type { MatchResult } from './game/sim';

type Screen = 'menu' | 'maps' | 'collection' | 'howto' | 'settings' | 'game';

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<Screen>('menu');
  const [mapId, setMapId] = useState('enchanted-forest');
  const [runId, setRunId] = useState(0);
  const audioRef = useRef<AudioEngine | null>(null);
  if (audioRef.current === null) audioRef.current = new AudioEngine();
  const audio = audioRef.current;

  useEffect(() => {
    persistSave(save);
    audio.setVolumes(save.settings.music, save.settings.sfx);
  }, [save, audio]);

  useEffect(() => {
    const unlock = () => {
      audio.unlock();
      if (audio.unlocked) {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [audio]);

  useEffect(() => {
    if (screen !== 'game') audio.setIntensity(0);
  }, [screen, audio]);

  const startGame = (id: string) => {
    audio.unlock();
    audio.play('click');
    setMapId(id);
    setRunId((n) => n + 1);
    setScreen('game');
  };

  const handleResult = (result: MatchResult) => {
    setSave((prev) => applyResult(prev, result));
  };

  const handleContinue = () => {
    const index = MAPS.findIndex((m) => m.id === mapId);
    const next = MAPS[index + 1];
    if (next) startGame(next.id);
    else {
      audio.play('click');
      setScreen('menu');
    }
  };

  const updateSettings = (settings: SaveData['settings']) => {
    setSave((prev) => ({ ...prev, settings }));
  };

  const backToMenu = () => {
    audio.play('click');
    setScreen('menu');
  };

  let content: ReactNode;
  if (screen === 'game') {
    content = (
      <GameView
        key={`${mapId}-${runId}`}
        map={getMap(mapId)}
        save={save}
        audio={audio}
        onExit={() => {
          audio.play('click');
          audio.setIntensity(0);
          setScreen('menu');
        }}
        onRetry={() => startGame(mapId)}
        onContinue={handleContinue}
        onResult={handleResult}
        onSettingsChange={updateSettings}
      />
    );
  } else if (screen === 'maps') {
    content = (
      <MapsScreen
        save={save}
        selectedId={mapId}
        onSelect={(id) => {
          audio.play('click');
          setMapId(id);
        }}
        onDeploy={startGame}
        onBack={backToMenu}
      />
    );
  } else if (screen === 'collection') {
    content = (
      <CollectionScreen
        save={save}
        onBack={backToMenu}
        onBuy={(id) => {
          const next = buyAttunement(save, id);
          if (next) {
            setSave(next);
            audio.play('upgrade');
          } else {
            audio.play('error');
          }
        }}
      />
    );
  } else if (screen === 'howto') {
    content = <HowToPlayScreen save={save} onBack={backToMenu} />;
  } else if (screen === 'settings') {
    content = (
      <SettingsScreen
        save={save}
        audio={audio}
        onChange={updateSettings}
        onReset={() => {
          if (window.confirm('Reset all RIFTLINE progression? Shards, attunements and best records will be erased.')) {
            setSave(defaultSave());
          }
        }}
        onBack={backToMenu}
      />
    );
  } else {
    content = (
      <MainMenu
        save={save}
        map={getMap(mapId)}
        audio={audio}
        onPlay={() => startGame(mapId)}
        onMaps={() => setScreen('maps')}
        onCollection={() => setScreen('collection')}
        onHowTo={() => setScreen('howto')}
        onSettings={() => setScreen('settings')}
      />
    );
  }

  return (
    <div className={`app-shell${screen === 'game' ? ' in-game' : ''}`}>
      <div className="stage-halo" aria-hidden="true" />
      <div className="stage-rail stage-rail-left" aria-hidden="true">
        <span className="rail-word">RIFTLINE</span>
        <span className="rail-line" />
        <span className="rail-note">Hold the line</span>
      </div>
      <div className="app-stage" data-screen={screen}>
        {content}
      </div>
      <div className="stage-rail stage-rail-right" aria-hidden="true">
        <span className="rail-note">9:16 battlefield</span>
        <span className="rail-line" />
        <span className="rail-note">Drag · zoom · full screen</span>
      </div>
    </div>
  );
}
