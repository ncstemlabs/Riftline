// Cross-browser progress sync, stored as one encrypted JSON record per Rift Key.
// The Rift Key never leaves the device: we send only a SHA-256 namespace and
// AES-GCM ciphertext to the storage service.

import { normalizeSave, type SaveData } from './save';

export const RIFT_KEY_PREFIX = 'RIFT';
const KEY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32 (no I, L, O, U)
const SYNC_META_KEY = 'riftline.sync.v1';
const DB_NAME = 'riftline-storage-v1';
const DB_STORE = 'kv';
const SYNC_BASE = 'https://mantledb.sh/v2';
const REQUEST_TIMEOUT_MS = 12000;

export type SyncFetch = typeof fetch;

export interface SyncMeta {
  v: 1;
  key: string;
  linkedAt: number;
  lastSyncAt: number;
}

export interface SyncResult {
  action: 'pulled' | 'pushed' | 'none';
  save: SaveData;
}

// ------------------------------------------------------------------ Rift Keys

export function generateRiftKey(): string {
  if (typeof crypto === 'undefined' || !crypto.getRandomValues) throw new Error('This browser cannot make a Rift Key.');
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (const byte of bytes) raw += KEY_ALPHABET[byte & 31];
  return formatRiftCode(raw);
}

function formatRiftCode(raw: string): string {
  return `${RIFT_KEY_PREFIX}-${raw.match(/.{4}/g)?.join('-') ?? raw}`;
}

/** Turns a typed key or a shared #sync= link into RIFT-XXXX-XXXX-XXXX-XXXX. */
export function normalizeRiftKey(input: string): string | null {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  if (!text) return null;
  const linkMatch = text.match(/[#?&]sync=([^&\s]+)/i);
  if (linkMatch) {
    try {
      text = decodeURIComponent(linkMatch[1]);
    } catch {
      text = linkMatch[1];
    }
  }
  text = text.toUpperCase().trim();
  text = text.replace(/^RIFT[\s:._-]*/, '');
  const raw = text
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (raw.length !== 16) return null;
  for (const ch of raw) if (!KEY_ALPHABET.includes(ch)) return null;
  return formatRiftCode(raw);
}

export function shareLinkFor(key: string, base?: string): string {
  const norm = normalizeRiftKey(key);
  if (!norm) throw new Error('That Rift Key is not valid.');
  const fallback = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const root = (base ?? fallback).replace(/[#?].*$/, '');
  return `${root}#sync=${encodeURIComponent(norm)}`;
}

// ------------------------------------------------------------------ encoding

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const normal = value.replace(/-/g, '+').replace(/_/g, '/');
  return fromBase64(normal + '='.repeat((4 - (normal.length % 4)) % 4));
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function subtle(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure sync needs HTTPS in a modern browser.');
  }
  return crypto.subtle;
}

async function deriveTarget(key: string): Promise<{ url: string; aesKey: CryptoKey }> {
  const norm = normalizeRiftKey(key);
  if (!norm) throw new Error('That Rift Key is not valid.');
  const enc = new TextEncoder();
  const [nsDigest, keyDigest] = await Promise.all([
    subtle().digest('SHA-256', enc.encode(`riftline.namespace.v1:${norm}`)),
    subtle().digest('SHA-256', enc.encode(`riftline.cipher.v1:${norm}`)),
  ]);
  const aesKey = await subtle().importKey('raw', keyDigest, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { url: `${SYNC_BASE}/rf-${toHex(new Uint8Array(nsDigest)).slice(0, 32)}/save`, aesKey };
}

async function encryptSave(key: string, save: SaveData): Promise<{ iv: string; data: string }> {
  const { aesKey } = await deriveTarget(key);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plain = new TextEncoder().encode(JSON.stringify(save));
  const cipher = await subtle().encrypt({ name: 'AES-GCM', iv }, aesKey, plain);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) };
}

async function decryptSave(key: string, ivText: string, dataText: string): Promise<SaveData> {
  const { aesKey } = await deriveTarget(key);
  const iv = fromBase64(ivText);
  const cipher = fromBase64(dataText);
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt({ name: 'AES-GCM', iv }, aesKey, cipher);
  } catch {
    throw new Error('This Rift Key cannot open the saved progress.');
  }
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as unknown;
  return normalizeSave(parsed);
}

// ------------------------------------------------------------------- network

async function request(url: string, init: RequestInit, f: SyncFetch): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await f(url, { ...init, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

export async function pushRemoteSave(key: string, save: SaveData, f: SyncFetch = fetch): Promise<void> {
  const { url } = await deriveTarget(key);
  const payload = await encryptSave(key, save);
  const res = await request(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ v: 1, iv: payload.iv, data: payload.data, at: save.updatedAt }),
    },
    f,
  );
  if (!res.ok) throw new Error(`Sync server answered ${res.status}.`);
}

export async function pullRemoteSave(key: string, f: SyncFetch = fetch): Promise<SaveData | null> {
  const { url } = await deriveTarget(key);
  const res = await request(url, { method: 'GET' }, f);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Sync server answered ${res.status}.`);
  let wrapper: { v?: number; iv?: string; data?: string; at?: number };
  try {
    wrapper = (await res.json()) as typeof wrapper;
  } catch {
    throw new Error('The sync server sent an unreadable reply.');
  }
  if (!wrapper || wrapper.v !== 1 || typeof wrapper.iv !== 'string' || typeof wrapper.data !== 'string') {
    throw new Error('The saved sync record is damaged.');
  }
  const save = await decryptSave(key, wrapper.iv, wrapper.data);
  if (typeof wrapper.at === 'number' && Number.isFinite(wrapper.at) && wrapper.at > save.updatedAt) {
    save.updatedAt = wrapper.at;
  }
  return save;
}

/**
 * Last-writer-wins sync. Pull first: if the cloud copy is newer, take it.
 * If this browser is newer (or the cloud is empty), upload this save.
 */
export async function reconcileSave(key: string, local: SaveData, f: SyncFetch = fetch): Promise<SyncResult> {
  const remote = await pullRemoteSave(key, f);
  if (remote && remote.updatedAt > local.updatedAt) return { action: 'pulled', save: remote };
  const outgoing = local.updatedAt > 0 ? local : { ...local, updatedAt: Date.now() };
  if (outgoing.updatedAt > (remote?.updatedAt ?? 0)) {
    await pushRemoteSave(key, outgoing, f);
    return { action: 'pushed', save: outgoing };
  }
  return { action: 'none', save: local };
}

// ------------------------------------------------------------- local sync meta

function normalizeMeta(raw: unknown): SyncMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<SyncMeta>;
  if (r.v !== 1) return null;
  const key = typeof r.key === 'string' ? normalizeRiftKey(r.key) : null;
  if (!key) return null;
  return {
    v: 1,
    key,
    linkedAt: typeof r.linkedAt === 'number' && Number.isFinite(r.linkedAt) ? r.linkedAt : 0,
    lastSyncAt: typeof r.lastSyncAt === 'number' && Number.isFinite(r.lastSyncAt) ? r.lastSyncAt : 0,
  };
}

export function loadSyncMeta(): SyncMeta | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SYNC_META_KEY);
    return raw ? normalizeMeta(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function openMetaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function persistSyncMeta(meta: SyncMeta): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    } catch {
      // ignore
    }
  }
  void (async () => {
    const db = await openMetaDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(meta, SYNC_META_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  })();
}

export function clearSyncMeta(): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(SYNC_META_KEY);
    } catch {
      // ignore
    }
  }
  void (async () => {
    const db = await openMetaDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(SYNC_META_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  })();
}

export async function recoverSyncMetaFromIdb(): Promise<SyncMeta | null> {
  const db = await openMetaDb();
  if (!db) return null;
  const raw = await new Promise<unknown>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(SYNC_META_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  return normalizeMeta(raw);
}

// ------------------------------------------------------ offline backup codes

/** A copy-paste text backup of the save, usable without any network. */
export function encodeSaveCode(save: SaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(save));
  return `RIFT1-${toBase64Url(bytes)}`;
}

export function decodeSaveCode(code: string): SaveData | null {
  if (typeof code !== 'string') return null;
  const cleaned = code.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  const body = cleaned.replace(/^RIFT1-/i, '');
  if (!/^[A-Za-z0-9_-]+$/.test(body)) return null;
  try {
    const bytes = fromBase64Url(body);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return normalizeSave(parsed);
  } catch {
    return null;
  }
}
