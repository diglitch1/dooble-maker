import type { Settings, SymbolSource } from '../types';

/**
 * Keeps the project between visits: pictures (as blobs) in IndexedDB, settings in
 * localStorage. Everything stays on this device.
 */
// Storage names keep the project's first name so saved projects still load.
const DB = 'dobby-dooble';
const SETTINGS_KEY = 'dobby-dooble:settings';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('symbols')) db.createObjectStore('symbols', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSymbols(): Promise<SymbolSource[]> {
  const db = await open();
  const tx = db.transaction(['symbols', 'meta'], 'readonly');
  const all = await request(tx.objectStore('symbols').getAll() as IDBRequest<SymbolSource[]>);
  const order = (await request(tx.objectStore('meta').get('order'))) as string[] | undefined;
  db.close();
  if (!order) return all;
  const pos = new Map(order.map((id, i) => [id, i]));
  return all.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
}

/** Replaces the stored list with `symbols` (blobs are stored once and reused by IndexedDB). */
export async function saveSymbols(symbols: SymbolSource[]): Promise<void> {
  const db = await open();
  const tx = db.transaction(['symbols', 'meta'], 'readwrite');
  const store = tx.objectStore('symbols');
  const keys = (await request(store.getAllKeys())) as string[];
  const keep = new Set(symbols.map((s) => s.id));
  for (const k of keys) if (!keep.has(k)) store.delete(k);
  for (const s of symbols) store.put(s);
  tx.objectStore('meta').put(symbols.map((s) => s.id), 'order');
  await done(tx);
  db.close();
}

export async function loadAsset(id: string): Promise<Blob | null> {
  const db = await open();
  const r = (await request(db.transaction('assets').objectStore('assets').get(id))) as Blob | undefined;
  db.close();
  return r ?? null;
}

export async function saveAsset(id: string, blob: Blob | null): Promise<void> {
  const db = await open();
  const tx = db.transaction('assets', 'readwrite');
  if (blob) tx.objectStore('assets').put(blob, id);
  else tx.objectStore('assets').delete(id);
  await done(tx);
  db.close();
}

export function loadSettings(): Partial<Settings> | null {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as Partial<Settings>) : null;
  } catch {
    return null;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: the app still works, it just won't remember */
  }
}
