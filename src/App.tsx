import { useEffect, useRef, useState } from 'react';
import { GameView } from './ui/GameView';
import { CollectionScreen, MainMenu, MapsScreen, SettingsScreen } from './ui/Menus';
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

type Screen = 'menu' | 'maps' | 'collection' | 'settings' | 'game';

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

  if (screen === 'game') {
    return (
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
  }

  if (screen === 'maps') {
    return (
      <MapsScreen
        save={save}
        selectedId={mapId}
        onSelect={(id) => {
          audio.play('click');
          setMapId(id);
        }}
        onDeploy={startGame}
        onBack={() => {
          audio.play('click');
          setScreen('menu');
        }}
      />
    );
  }

  if (screen === 'collection') {
    return (
      <CollectionScreen
        save={save}
        onBack={() => {
          audio.play('click');
          setScreen('menu');
        }}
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
  }

  if (screen === 'settings') {
    return (
      <SettingsScreen
        save={save}
        audio={audio}
        onChange={updateSettings}
        onReset={() => {
          if (window.confirm('Reset all RIFTLINE progression? Shards, attunements and best records will be erased.')) {
            setSave(defaultSave());
          }
        }}
        onBack={() => {
          audio.play('click');
          setScreen('menu');
        }}
      />
    );
  }

  return (
    <MainMenu
      save={save}
      map={getMap(mapId)}
      audio={audio}
      onPlay={() => startGame(mapId)}
      onMaps={() => setScreen('maps')}
      onCollection={() => setScreen('collection')}
      onSettings={() => setScreen('settings')}
    />
  );
}
