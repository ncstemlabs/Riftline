import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { GameView } from './ui/GameView';
import { CollectionScreen, HowToPlayScreen, MainMenu, MapsScreen, SettingsScreen } from './ui/Menus';
import { SyncScreen, type LinkActionResult, type SyncUiStatus } from './ui/SyncScreen';
import { AudioEngine } from './game/audio';
import {
  applyResult,
  buyAttunement,
  clearRun,
  collectAchievements,
  defaultSave,
  hasProgress,
  loadRun,
  loadSave,
  normalizeSave,
  persistSave,
  recoverRunFromIdb,
  recoverSaveFromIdb,
  saveRun,
  touchSave,
  type AchievementDef,
  type SaveData,
  type StoredRun,
} from './game/save';
import {
  clearSyncMeta,
  decodeSaveCode,
  generateRiftKey,
  loadSyncMeta,
  normalizeRiftKey,
  persistSyncMeta,
  pullRemoteSave,
  pushRemoteSave,
  reconcileSave,
  recoverSyncMetaFromIdb,
  type SyncMeta,
} from './game/sync';
import { MAPS, getMap } from './game/maps';
import type { MatchResult } from './game/sim';

type Screen = 'menu' | 'maps' | 'collection' | 'howto' | 'settings' | 'sync' | 'game';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function syncKeyFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.hash.match(/sync=([^&]+)/);
  if (!match) return null;
  try {
    return normalizeRiftKey(decodeURIComponent(match[1]));
  } catch {
    return normalizeRiftKey(match[1]);
  }
}

function clearLocationHash(): void {
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch {
    // Some embedded frames refuse history changes.
  }
}

export default function App() {
  const [boot] = useState(() => {
    const collected = collectAchievements(loadSave());
    return {
      save: collected.save,
      syncMeta: loadSyncMeta(),
      activeRun: loadRun(),
    };
  });
  const [save, setSave] = useState<SaveData>(boot.save);
  const [screen, setScreen] = useState<Screen>('menu');
  const [mapId, setMapId] = useState('enchanted-forest');
  const [runId, setRunId] = useState(0);
  const [resumeRun, setResumeRun] = useState<StoredRun | null>(null);
  const [activeRun, setActiveRun] = useState<StoredRun | null>(boot.activeRun);
  const [syncMeta, setSyncMeta] = useState<SyncMeta | null>(boot.syncMeta);
  const [syncStatus, setSyncStatus] = useState<SyncUiStatus>(boot.syncMeta ? 'syncing' : 'local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  /** False until the one-time IndexedDB recovery pass finishes, so boot never overwrites a backup. */
  const [hydrated, setHydrated] = useState(false);
  const [lastUnlocked, setLastUnlocked] = useState<AchievementDef[]>([]);
  const [collectionNotice, setCollectionNotice] = useState<string | null>(null);
  const [pendingShareKey, setPendingShareKey] = useState<string | null>(null);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);

  const audioRef = useRef<AudioEngine | null>(null);
  if (audioRef.current === null) audioRef.current = new AudioEngine();
  const audio = audioRef.current;

  const saveRef = useRef(save);
  saveRef.current = save;
  const syncMetaRef = useRef(syncMeta);
  syncMetaRef.current = syncMeta;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  /** Set when a save came from the cloud, so the save effect does not bounce it back. */
  const appliedRemote = useRef(false);
  const syncBusyRef = useRef(false);
  const syncPendingRef = useRef(false);

  const commitSave = useCallback((next: SaveData) => {
    appliedRemote.current = false;
    saveRef.current = next;
    setSave(next);
    persistSave(next);
  }, []);

  // One serialised sync pass: pull the cloud copy, keep the newer save.
  const runSync = useCallback(async (): Promise<string | null> => {
    const meta = syncMetaRef.current;
    if (!meta) return null;
    if (syncBusyRef.current) {
      syncPendingRef.current = true;
      return null;
    }
    syncBusyRef.current = true;
    setSyncBusy(true);
    setSyncStatus('syncing');
    let error: string | null = null;
    try {
      do {
        syncPendingRef.current = false;
        const currentMeta = syncMetaRef.current;
        if (!currentMeta) break;
        const local = saveRef.current;
        const result = await reconcileSave(currentMeta.key, local);
        if (!syncMetaRef.current) break;
        if (syncMetaRef.current.key !== currentMeta.key) {
          // The key changed while this pass was in flight; reconcile the new one.
          syncPendingRef.current = true;
          continue;
        }
        if (result.action === 'pulled') {
          if (saveRef.current.updatedAt === local.updatedAt) {
            appliedRemote.current = true;
            saveRef.current = result.save;
            setSave(result.save);
            persistSave(result.save);
          } else {
            // A local change landed while we were downloading. Run again; the
            // newer local save will be uploaded instead of overwritten.
            syncPendingRef.current = true;
          }
        } else if (result.action === 'pushed' && result.save !== local) {
          // The save had no timestamp yet; keep the stamped copy locally too.
          saveRef.current = result.save;
          setSave(result.save);
          persistSave(result.save);
        }
        const stamped: SyncMeta = { ...currentMeta, lastSyncAt: Date.now() };
        syncMetaRef.current = stamped;
        setSyncMeta(stamped);
        persistSyncMeta(stamped);
      } while (syncPendingRef.current);
      if (!syncMetaRef.current) {
        // This browser was unlinked while the sync pass was running.
        setSyncStatus('local');
        setSyncError(null);
        return null;
      }
      setSyncStatus('synced');
      setSyncError(null);
    } catch (err) {
      if (!syncMetaRef.current) {
        setSyncStatus('local');
        setSyncError(null);
        return null;
      }
      error = err instanceof Error ? err.message : 'Sync failed. Check your connection.';
      setSyncStatus('offline');
      setSyncError(error);
    } finally {
      syncBusyRef.current = false;
      setSyncBusy(false);
    }
    return error;
  }, []);

  const applyLinkedMeta = useCallback((meta: SyncMeta) => {
    syncMetaRef.current = meta;
    setSyncMeta(meta);
    persistSyncMeta(meta);
  }, []);

  const createKey = useCallback(async (): Promise<LinkActionResult> => {
    if (!window.confirm('Create a Rift Key for this save? Keep the key private — anyone who has it can open and change your progress.')) {
      return { ok: false, cancelled: true };
    }
    try {
      const key = generateRiftKey();
      const stamped = touchSave(saveRef.current);
      commitSave(stamped);
      applyLinkedMeta({ v: 1, key, linkedAt: Date.now(), lastSyncAt: 0 });
      setSyncError(null);
      const err = await runSync();
      return err ? { ok: false, error: err } : { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not create a Rift Key.' };
    }
  }, [applyLinkedMeta, commitSave, runSync]);

  const joinKey = useCallback(
    async (rawKey: string): Promise<LinkActionResult> => {
      const key = normalizeRiftKey(rawKey);
      if (!key) return { ok: false, error: 'That Rift Key is not valid. It should look like RIFT-XXXX-XXXX-XXXX-XXXX.' };
      if (syncBusyRef.current) return { ok: false, error: 'Sync is already running. Wait a moment, then try again.' };
      const previousMeta = syncMetaRef.current;
      const previousStatus: SyncUiStatus = previousMeta ? 'synced' : 'local';
      syncBusyRef.current = true;
      setSyncBusy(true);
      setSyncStatus('syncing');
      try {
        const remote = await pullRemoteSave(key);
        const local = saveRef.current;
        if (remote && hasProgress(local)) {
          const ok = window.confirm(
            `This browser has its own progress. Linking it to this Rift Key will replace that progress with the synced save (${remote.shards} shards, ${remote.totals.victories} victories). Continue?`,
          );
          if (!ok) {
            setSyncStatus(previousStatus);
            return { ok: false, cancelled: true };
          }
        } else if (!remote && hasProgress(local) && previousMeta && previousMeta.key !== key) {
          const ok = window.confirm(
            'Switch this browser to a different Rift Key? Its current progress will be uploaded under the new key.',
          );
          if (!ok) {
            setSyncStatus(previousStatus);
            return { ok: false, cancelled: true };
          }
        }
        let nextSave: SaveData;
        if (remote) {
          const collected = collectAchievements(remote);
          nextSave = collected.save;
          appliedRemote.current = collected.unlocked.length === 0;
          saveRef.current = nextSave;
          setSave(nextSave);
          persistSave(nextSave);
        } else {
          nextSave = local.updatedAt > 0 ? local : touchSave(local);
          await pushRemoteSave(key, nextSave);
          appliedRemote.current = true;
          saveRef.current = nextSave;
          setSave(nextSave);
          persistSave(nextSave);
        }
        applyLinkedMeta({ v: 1, key, linkedAt: Date.now(), lastSyncAt: Date.now() });
        setSyncStatus('synced');
        setSyncError(null);
        if (!appliedRemote.current) {
          // Newly unlocked achievements from an older cloud save need uploading.
          window.setTimeout(() => void runSync(), 0);
        }
        return { ok: true };
      } catch (err) {
        setSyncStatus(previousMeta ? 'offline' : 'local');
        const message =
          err instanceof Error && err.name === 'AbortError'
            ? 'The sync server took too long to answer. Check your connection and try again.'
            : err instanceof Error
              ? err.message
              : 'Could not link with that Rift Key.';
        return { ok: false, error: message };
      } finally {
        syncBusyRef.current = false;
        setSyncBusy(false);
      }
    },
    [applyLinkedMeta, runSync],
  );

  const unlinkBrowser = useCallback(() => {
    clearSyncMeta();
    syncMetaRef.current = null;
    setSyncMeta(null);
    setSyncStatus('local');
    setSyncError(null);
  }, []);

  const importSaveCode = useCallback(
    async (code: string): Promise<string | null> => {
      const decoded = decodeSaveCode(code);
      if (!decoded) return 'That backup code is not valid. Paste the whole code that starts with RIFT1-.';
      if (
        hasProgress(saveRef.current) &&
        !window.confirm('Restore this backup code? It replaces the progress saved in this browser.')
      ) {
        return 'Restore cancelled. Nothing changed.';
      }
      const collected = collectAchievements(decoded);
      const stamped = touchSave(collected.save);
      commitSave(stamped);
      if (collected.unlocked.length > 0) {
        setCollectionNotice(`Warden's log: ${collected.unlocked.map((a) => a.name).join(', ')} unlocked.`);
      }
      const meta = syncMetaRef.current;
      if (meta) {
        try {
          await pushRemoteSave(meta.key, stamped);
          const updated: SyncMeta = { ...meta, lastSyncAt: Date.now() };
          applyLinkedMeta(updated);
          setSyncStatus('synced');
          setSyncError(null);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Upload failed.';
          setSyncStatus('offline');
          setSyncError(message);
          return `Restored on this device, but the upload failed (${message}). It will retry.`;
        }
      }
      return null;
    },
    [applyLinkedMeta, commitSave],
  );

  // Persist every save change and push it to the cloud when linked.
  // Wait for boot recovery first so a default save never overwrites an IndexedDB backup.
  useEffect(() => {
    if (!hydrated) return;
    persistSave(save);
    audio.setVolumes(save.settings.music, save.settings.sfx);
    if (appliedRemote.current) {
      appliedRemote.current = false;
      return;
    }
    if (!syncMetaRef.current) return;
    const timer = window.setTimeout(() => void runSync(), 900);
    return () => window.clearTimeout(timer);
  }, [save, audio, runSync, hydrated]);

  // Wake-up sync: on load, when the tab becomes visible, when the network returns, and once in a while.
  useEffect(() => {
    if (!hydrated || !syncMetaRef.current) return;
    void runSync();
    const wake = () => {
      if (document.visibilityState === 'visible') void runSync();
    };
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible' && screenRef.current !== 'game') void runSync();
    }, 30000);
    return () => {
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
      window.clearInterval(poll);
    };
  }, [runSync, hydrated]);

  // Other open tabs share localStorage. Adopt their newer save and link state
  // instead of later overwriting them with this tab's stale copy.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      if (event.key === 'riftline.save.v1' && event.newValue) {
        try {
          const incoming = normalizeSave(JSON.parse(event.newValue) as unknown);
          if (incoming.updatedAt > saveRef.current.updatedAt) {
            saveRef.current = incoming;
            setSave(incoming);
          }
        } catch {
          // Ignore a damaged value; this tab keeps its own save.
        }
      } else if (event.key === 'riftline.sync.v1' || event.key === null) {
        const nextMeta = loadSyncMeta();
        const current = syncMetaRef.current;
        if ((nextMeta?.key ?? null) !== (current?.key ?? null)) {
          syncMetaRef.current = nextMeta;
          setSyncMeta(nextMeta);
          setSyncError(null);
          if (nextMeta) {
            setSyncStatus('syncing');
            void runSync();
          } else {
            setSyncStatus('local');
          }
        } else if (nextMeta) {
          syncMetaRef.current = nextMeta;
          setSyncMeta(nextMeta);
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [runSync]);

  // A Rift Key link opened while the app is already running changes only the hash.
  useEffect(() => {
    if (!hydrated) return;
    const onHash = () => {
      const hashKey = syncKeyFromHash();
      if (!hashKey) return;
      clearLocationHash();
      if (syncMetaRef.current?.key === hashKey) {
        void runSync();
        return;
      }
      if (!syncMetaRef.current && !hasProgress(saveRef.current)) {
        void joinKey(hashKey).then((result) => {
          if (!result.ok && !result.cancelled) {
            setPendingShareKey(hashKey);
            setScreen('sync');
          }
        });
        return;
      }
      setPendingShareKey(hashKey);
      setScreen('sync');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [hydrated, joinKey, runSync]);

  // Recovery pass: IndexedDB backups, then a Rift Key shared through the URL.
  useEffect(() => {
    let alive = true;
    const boot = async () => {
      if (!hasProgress(saveRef.current)) {
        const recovered = await recoverSaveFromIdb();
        if (alive && recovered) {
          const collected = collectAchievements(recovered);
          commitSave(collected.save);
        }
      }
      if (!syncMetaRef.current) {
        const meta = await recoverSyncMetaFromIdb();
        if (alive && meta) {
          applyLinkedMeta(meta);
          setSyncStatus('syncing');
        }
      }
      if (!loadRun()) {
        const run = await recoverRunFromIdb();
        if (alive && run) {
          saveRun(run);
          setActiveRun(run);
        }
      }
      if (alive) setHydrated(true);
      const hashKey = syncKeyFromHash();
      if (hashKey) {
        clearLocationHash();
        if (alive && !syncMetaRef.current && !hasProgress(saveRef.current)) {
          const result = await joinKey(hashKey);
          if (alive && !result.ok && !result.cancelled) {
            setPendingShareKey(hashKey);
            setScreen('sync');
          }
        } else if (alive && syncMetaRef.current?.key === hashKey) {
          // Already linked to this key; stay on the menu and refresh quietly.
          void runSync();
        } else if (alive) {
          setPendingShareKey(hashKey);
          setScreen('sync');
        }
      }
    };
    void boot();
    return () => {
      alive = false;
    };
  }, [applyLinkedMeta, commitSave, joinKey, runSync]);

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

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const installApp = useCallback(async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
    } catch {
      // The browser can refuse a repeated prompt; the manual steps stay visible.
    }
    setInstallEvent(null);
  }, [installEvent]);

  const startGame = (id: string) => {
    audio.unlock();
    audio.play('click');
    clearRun();
    setActiveRun(null);
    setResumeRun(null);
    setLastUnlocked([]);
    setCollectionNotice(null);
    setMapId(id);
    setRunId((n) => n + 1);
    setScreen('game');
  };

  const resumeBattle = () => {
    if (!activeRun) return;
    audio.unlock();
    audio.play('click');
    setMapId(activeRun.mapId);
    setResumeRun(activeRun);
    setLastUnlocked([]);
    setRunId((n) => n + 1);
    setScreen('game');
  };

  const handleResult = (result: MatchResult) => {
    const base = applyResult(saveRef.current, result);
    const { save: next, unlocked } = collectAchievements(base);
    commitSave(next);
    clearRun();
    setActiveRun(null);
    setLastUnlocked(unlocked);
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
    commitSave(touchSave({ ...saveRef.current, settings }));
  };

  const backToMenu = () => {
    audio.play('click');
    setScreen('menu');
  };

  const openSync = () => {
    audio.play('click');
    setPendingShareKey(null);
    setScreen('sync');
  };

  const nextMapName = (() => {
    const index = MAPS.findIndex((m) => m.id === mapId);
    return MAPS[index + 1]?.name ?? null;
  })();

  let content: ReactNode;
  if (screen === 'game') {
    content = (
      <GameView
        key={`${mapId}-${runId}`}
        map={getMap(mapId)}
        save={save}
        audio={audio}
        resume={resumeRun}
        lastUnlocked={lastUnlocked}
        nextMapName={nextMapName}
        onExit={() => {
          audio.play('click');
          audio.setIntensity(0);
          setActiveRun(loadRun());
          setResumeRun(null);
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
        notice={collectionNotice}
        onBack={backToMenu}
        onBuy={(id) => {
          const next = buyAttunement(saveRef.current, id);
          if (next) {
            const collected = collectAchievements(next);
            commitSave(collected.save);
            audio.play('upgrade');
            setCollectionNotice(
              collected.unlocked.length > 0
                ? `Warden's log: ${collected.unlocked.map((a) => `${a.name} (+${a.reward} shards)`).join(', ')}.`
                : null,
            );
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
        syncKey={syncMeta?.key ?? null}
        onOpenSync={openSync}
        onChange={updateSettings}
        onReset={() => {
          const linked = !!syncMetaRef.current;
          const message = linked
            ? 'Reset all RIFTLINE progression? Shards, attunements, best records and trophies will be erased here and in the shared save for every linked browser. Settings stay. This cannot be undone.'
            : 'Reset all RIFTLINE progression? Shards, attunements, best records and trophies will be erased. Settings stay. This cannot be undone.';
          if (!window.confirm(message)) return;
          clearRun();
          setActiveRun(null);
          setResumeRun(null);
          setLastUnlocked([]);
          setCollectionNotice(null);
          const fresh = defaultSave();
          fresh.settings = saveRef.current.settings;
          commitSave(touchSave(fresh));
          if (syncMetaRef.current) window.setTimeout(() => void runSync(), 0);
        }}
        onBack={backToMenu}
      />
    );
  } else if (screen === 'sync') {
    content = (
      <SyncScreen
        save={save}
        status={syncStatus}
        syncKey={syncMeta?.key ?? null}
        lastSyncAt={syncMeta?.lastSyncAt ?? 0}
        busy={syncBusy}
        error={syncError}
        initialKey={pendingShareKey ?? ''}
        hasProgress={hasProgress(save)}
        canInstall={!!installEvent}
        onBack={backToMenu}
        onCreate={createKey}
        onJoin={joinKey}
        onSyncNow={runSync}
        onUnlink={() => {
          if (!window.confirm('Unlink this browser? Progress stays on this device, but it will stop syncing until you link again.')) return;
          unlinkBrowser();
        }}
        onImport={importSaveCode}
        onInstall={() => void installApp()}
      />
    );
  } else {
    content = (
      <MainMenu
        save={save}
        map={getMap(mapId)}
        audio={audio}
        syncLinked={!!syncMeta}
        activeRun={activeRun}
        onResume={resumeBattle}
        onPlay={() => startGame(mapId)}
        onMaps={() => setScreen('maps')}
        onCollection={() => {
          setCollectionNotice(null);
          setScreen('collection');
        }}
        onSync={openSync}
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
