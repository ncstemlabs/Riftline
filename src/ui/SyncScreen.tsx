import { useEffect, useState, type FormEvent } from 'react';
import type { SaveData } from '../game/save';
import { encodeSaveCode, normalizeRiftKey, shareLinkFor } from '../game/sync';
import { getMap } from '../game/maps';
import { MapPreview } from './CanvasArt';
import { Icon } from './icons';

export type SyncUiStatus = 'local' | 'syncing' | 'synced' | 'offline';

/** Result of creating a key or joining one; cancelled means the user declined the confirm dialog. */
export type LinkActionResult =
  | { ok: true }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled?: false; error: string };

interface SyncScreenProps {
  save: SaveData;
  status: SyncUiStatus;
  syncKey: string | null;
  lastSyncAt: number;
  busy: boolean;
  error: string | null;
  initialKey: string;
  hasProgress: boolean;
  canInstall: boolean;
  onBack: () => void;
  onCreate: () => Promise<LinkActionResult>;
  onJoin: (key: string) => Promise<LinkActionResult>;
  onSyncNow: () => Promise<string | null>;
  onUnlink: () => void;
  onImport: (code: string) => Promise<string | null>;
  onInstall: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard permission can be refused in an embedded frame.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function timeAgo(ts: number): string {
  if (!ts) return 'not yet';
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function isStandalone(): boolean {
  try {
    return !!window.matchMedia?.('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}

export function SyncScreen({
  save,
  status,
  syncKey,
  lastSyncAt,
  busy,
  error,
  initialKey,
  hasProgress: localHasProgress,
  canInstall,
  onBack,
  onCreate,
  onJoin,
  onSyncNow,
  onUnlink,
  onImport,
  onInstall,
}: SyncScreenProps) {
  const [joinInput, setJoinInput] = useState(initialKey);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<'key' | 'link' | 'backup' | null>(null);
  const [backupInput, setBackupInput] = useState('');
  const [backupMessage, setBackupMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
  }, []);

  useEffect(() => {
    if (initialKey) setJoinInput(initialKey);
  }, [initialKey]);

  useEffect(() => {
    if (syncKey !== null) return;
    setNotice(null);
    setJoinError(null);
  }, [syncKey]);

  const flashCopy = (which: 'key' | 'link' | 'backup', ok: boolean, text: string) => {
    if (!ok) {
      setNotice(text);
      return;
    }
    setNotice(null);
    setCopied(which);
    window.setTimeout(() => setCopied((current) => (current === which ? null : current)), 2200);
  };

  const handleCreate = async () => {
    setJoinError(null);
    setNotice(null);
    const result = await onCreate();
    if (result.ok) setNotice('Rift Key created. This browser is now linked.');
    else if (!result.cancelled) setJoinError(result.error);
  };

  const handleJoin = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const key = normalizeRiftKey(joinInput);
    if (!key) {
      setJoinError('That key does not look right. Use the RIFT-XXXX-XXXX-XXXX-XXXX format.');
      return;
    }
    setJoinError(null);
    const result = await onJoin(key);
    if (result.ok) {
      setJoinInput('');
      setNotice('Linked. Both browsers now share one save.');
    } else if (!result.cancelled) {
      setJoinError(result.error);
    }
  };

  const handleSyncNow = async () => {
    setJoinError(null);
    setNotice(null);
    const err = await onSyncNow();
    if (err) setJoinError(err);
    else setNotice('Up to date.');
  };

  const handleCopyKey = async () => {
    if (!syncKey) return;
    const ok = await copyText(syncKey);
    flashCopy('key', ok, 'Could not copy. Select the key and copy it by hand.');
  };

  const handleCopyLink = async () => {
    if (!syncKey) return;
    const ok = await copyText(shareLinkFor(syncKey));
    flashCopy('link', ok, 'Could not copy the link. Copy the Rift Key instead.');
  };

  const handleCopyBackup = async () => {
    const ok = await copyText(encodeSaveCode(save));
    flashCopy('backup', ok, 'Could not copy the backup code.');
    if (ok) setBackupMessage({ text: 'Backup code copied.', bad: false });
  };

  const handleImport = async () => {
    setJoinError(null);
    const code = backupInput.trim();
    if (!code) {
      setBackupMessage({ text: 'Paste a backup code first.', bad: true });
      return;
    }
    const err = await onImport(code);
    if (err) setBackupMessage({ text: err, bad: !err.toLowerCase().includes('cancelled') });
    else {
      setBackupInput('');
      setBackupMessage({ text: 'Backup restored on this browser.', bad: false });
    }
  };

  const statusText =
    status === 'syncing'
      ? 'Syncing…'
      : status === 'synced'
        ? 'Synced'
        : status === 'offline'
          ? 'Offline — will retry'
          : 'Only on this device';
  const statusClass = status === 'syncing' ? 'syncing' : status === 'synced' ? 'synced' : status === 'offline' ? 'offline' : 'local';

  const joinForm = (
    <form className="sync-join" onSubmit={(event) => void handleJoin(event)}>
      <label htmlFor="sync-key-input">Rift Key</label>
      <div className="sync-input-row">
        <input
          id="sync-key-input"
          value={joinInput}
          onChange={(event) => setJoinInput(event.target.value)}
          placeholder="RIFT-XXXX-XXXX-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
        />
        <button className="btn btn-primary btn-small" type="submit" disabled={busy || !joinInput.trim()}>
          <Icon name="link" size={14} />
          Link
        </button>
      </div>
      <p className="sync-fine">
        If this browser already has progress, linking to a key with saved progress will ask before it replaces it.
      </p>
    </form>
  );

  return (
    <div className="screen sub-screen sync-screen">
      <div className="screen-backdrop">
        <MapPreview map={getMap('enchanted-forest')} />
      </div>
      <div className="backdrop-shade strong" />
      <div className="sub-scroll">
        <header className="screen-head">
          <button className="btn btn-ghost btn-back" onClick={onBack}>
            <Icon name="back" size={16} />
            Back
          </button>
          <div className="screen-head-title">
            <span className="eyebrow">Link browsers</span>
            <h1>Save &amp; sync</h1>
          </div>
          <div className="shard-balance compact" title="Rift Shards">
            <Icon name="shard" size={16} />
            <strong>{save.shards}</strong>
          </div>
        </header>

        <p className="screen-lede">
          Your progress is saved on this device. A browser and a home-screen app keep separate saves, so link them
          once with a Rift Key. After that, progress follows you automatically.
        </p>

        {initialKey && initialKey !== syncKey && (
          <div className="sync-hint panel" role="status">
            <Icon name="link" size={15} />
            <span>
              {syncKey
                ? 'A different Rift Key came with your link. Tap Link below to switch to it.'
                : 'A Rift Key came with your link. It is filled in below — tap Link to use it here.'}
            </span>
          </div>
        )}

        <section className={`sync-card panel${syncKey ? ' is-linked' : ''}`}>
          <div className="sync-state-row">
            <span className={`sync-badge ${statusClass}`}>
              <Icon name={syncKey ? (status === 'offline' ? 'cloud' : status === 'synced' ? 'check' : 'refresh') : 'lock'} size={13} />
              {statusText}
            </span>
            <span className="sync-count">
              {save.shards} shards · {save.totals.victories} victories · {save.totals.runs} runs
            </span>
          </div>

          {syncKey ? (
            <>
              <h2 className="sync-title">This browser is linked</h2>
              <p className="sync-copy">
                Enter this Rift Key in another browser or in your home-screen app to share this save. Keep it
                private: anyone who has it can open and change your progress.
              </p>
              <div className="sync-key-box">
                <span className="eyebrow">Your Rift Key</span>
                <code>{syncKey}</code>
              </div>
              <div className="sync-actions">
                <button className="btn btn-primary btn-small" onClick={() => void handleSyncNow()} disabled={busy}>
                  <Icon name="refresh" size={14} />
                  {busy ? 'Syncing…' : 'Sync now'}
                </button>
                <button className="btn btn-small" onClick={() => void handleCopyKey()}>
                  <Icon name={copied === 'key' ? 'check' : 'copy'} size={14} />
                  {copied === 'key' ? 'Key copied' : 'Copy key'}
                </button>
                <button className="btn btn-small" onClick={() => void handleCopyLink()}>
                  <Icon name={copied === 'link' ? 'check' : 'link'} size={14} />
                  {copied === 'link' ? 'Link copied' : 'Copy link'}
                </button>
              </div>
              <div className="sync-meta-row">
                <span>Last synced: {timeAgo(lastSyncAt)}</span>
                <button className="sync-unlink" onClick={onUnlink}>
                  Unlink this browser (keeps progress here)
                </button>
              </div>
              {initialKey && initialKey !== syncKey && (
                <div className="sync-switch">
                  <div className="sync-or" aria-hidden="true">
                    <span>switch to the key from your link</span>
                  </div>
                  {joinForm}
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="sync-title">
                {localHasProgress ? 'Keep the progress on this browser' : 'Start a shared save'}
              </h2>
              <p className="sync-copy">
                Create a Rift Key here to upload this save. Then open Save &amp; sync in your other browser and enter
                the same key.
              </p>
              <button className="btn btn-primary sync-primary" onClick={() => void handleCreate()} disabled={busy}>
                <Icon name="key" size={16} />
                {busy ? 'Working…' : 'Create a Rift Key'}
              </button>

              <div className="sync-or" aria-hidden="true">
                <span>or enter a key from another browser</span>
              </div>

              {joinForm}
            </>
          )}

          {(error || joinError) && (
            <div className="sync-error" role="alert">
              <Icon name="info" size={14} />
              <span>{joinError ?? error}</span>
            </div>
          )}
          {notice && !error && !joinError && (
            <div className="sync-notice" role="status">
              <Icon name="check" size={14} />
              <span>{notice}</span>
            </div>
          )}
        </section>

        <section className="sync-steps panel">
          <span className="eyebrow">How linking works</span>
          <ol>
            <li>
              <strong>Create the key in the browser that has your progress.</strong> It uploads a private, encrypted
              copy.
            </li>
            <li>
              <strong>Open Save &amp; sync in the other app.</strong> That can be Chrome, another browser, or the
              home-screen app.
            </li>
            <li>
              <strong>Enter the same Rift Key and tap Link.</strong> Wins, shards, upgrades, settings and records now
              stay together.
            </li>
          </ol>
          <p className="sync-fine">
            Browsers cannot read each other&apos;s local storage. The Rift Key is the bridge. Without a key, each
            browser keeps its own separate save on this device. If two linked browsers change progress before they
            sync, the newest change wins.
          </p>
        </section>

        <details className="sync-details panel">
          <summary>
            <span>
              <Icon name="key" size={16} /> Manual backup &amp; restore
            </span>
            <Icon name="chevronRight" size={16} className="sync-details-chevron" />
          </summary>
          <div className="sync-details-body">
            <p className="sync-copy">
              A backup code moves progress without the network. Copy this code and keep it somewhere safe.
            </p>
            <button className="btn btn-small" onClick={() => void handleCopyBackup()}>
              <Icon name={copied === 'backup' ? 'check' : 'copy'} size={14} />
              {copied === 'backup' ? 'Backup code copied' : 'Copy backup code'}
            </button>
            <label htmlFor="sync-backup-input">Restore from a backup code</label>
            <textarea
              id="sync-backup-input"
              value={backupInput}
              onChange={(event) => setBackupInput(event.target.value)}
              placeholder="Paste a code that starts with RIFT1-"
              rows={3}
              spellCheck={false}
            />
            <div className="sync-backup-actions">
              <button className="btn btn-primary btn-small" onClick={() => void handleImport()} disabled={busy || !backupInput.trim()}>
                <Icon name="download" size={14} />
                Restore code
              </button>
              {backupMessage && (
                <span className={`sync-backup-msg${backupMessage.bad ? ' bad' : ''}`} role="status">
                  {backupMessage.text}
                </span>
              )}
            </div>
            <p className="sync-fine">Restoring replaces this browser&apos;s save. If this browser is linked, the restored save is uploaded too.</p>
          </div>
        </details>

        <details className="sync-details panel">
          <summary>
            <span>
              <Icon name="download" size={16} /> Install on your phone
            </span>
            <Icon name="chevronRight" size={16} className="sync-details-chevron" />
          </summary>
          <div className="sync-details-body">
            <p className="sync-copy">
              Add RIFTLINE to your home screen for full screen play and offline loading. The installed app keeps its
              own save, so remember to link it with your Rift Key above.
            </p>
            {installed ? (
              <p className="sync-installed">
                <Icon name="check" size={14} /> You are playing from the installed app.
              </p>
            ) : canInstall ? (
              <button className="btn btn-primary btn-small" onClick={onInstall}>
                <Icon name="download" size={14} />
                Install RIFTLINE
              </button>
            ) : (
              <ul className="sync-install-list">
                <li>
                  <strong>Android (Chrome):</strong> open the browser menu and choose Add to Home screen, then Install.
                </li>
                <li>
                  <strong>iPhone (Safari):</strong> tap Share, then Add to Home Screen.
                </li>
              </ul>
            )}
            {!installed && canInstall && (
              <ul className="sync-install-list">
                <li>
                  <strong>iPhone (Safari):</strong> tap Share, then Add to Home Screen.
                </li>
              </ul>
            )}
          </div>
        </details>

        <p className="settings-footnote">
          Saves are stored on this device and, when linked, in an encrypted cloud record under your Rift Key.
        </p>
      </div>
    </div>
  );
}
