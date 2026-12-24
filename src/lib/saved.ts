/** Documents the person uploaded or loaded from a link, kept on this device in IndexedDB
 *  so they can be reopened from the Home screen's Document dropdown. Nothing leaves the device. */
import type { Chunk, DocumentManifest, DocumentSource, ScrollEntry, SubsectionEntry } from '../engine/schema';
import { memoryLoader } from '../engine/assemble';

export const SAVED_PREFIX = 'saved:';
export const isSavedId = (id: string) => id.startsWith(SAVED_PREFIX);
export const savedRoute = (id: string) => `#/read/${encodeURIComponent(SAVED_PREFIX + id)}`;

export interface SavedMeta {
  id: string;
  /** What makes two saves "the same file": the link, or the file's name and size. */
  key: string;
  title: string;
  pageCount: number;
  /** file name, or the link it came from */
  origin: string;
  fromUrl: boolean;
  savedAt: number;
  openedAt: number;
}

interface SavedRecord extends SavedMeta {
  manifest: DocumentManifest;
  scrollMap: ScrollEntry[];
  subsectionIndex: SubsectionEntry[];
  chunks: Chunk[];
}

const DB_NAME = 'advanced-scroll';
const STORE = 'saved';

export type SaveResult = { ok: true; id: string; replaced: boolean } | { ok: false; reason: 'unavailable' | 'quota' | 'error' };

export const SAVE_FAILED_NOTE = 'This file is open, but it could not be saved on this device, so it won’t appear in the Document list on Home.';
export const SAVE_QUOTA_NOTE = 'This file is open, but there isn’t enough space to save it on this device, so it won’t appear in the Document list on Home. Removing older saved files can free up space.';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let idb: IDBFactory | undefined;
    try { idb = globalThis.indexedDB; } catch { idb = undefined; }
    if (!idb) { reject(new Error('unavailable')); return; }
    let req: IDBOpenDBRequest;
    try { req = idb.open(DB_NAME, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('key', 'key', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('unavailable'));
    req.onblocked = () => reject(new Error('blocked'));
  });
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, mode);
    const done = new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error ?? new Error('aborted')); });
    const result = await fn(tx.objectStore(STORE));
    await done;
    return result;
  } finally {
    db.close();
  }
}

const validMeta = (r: unknown): r is SavedRecord => {
  const x = r as Partial<SavedRecord> | null;
  return !!x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.pageCount === 'number' && Number.isFinite(x.pageCount)
  && !!x.manifest && Array.isArray(x.scrollMap) && Array.isArray(x.subsectionIndex) && Array.isArray(x.chunks);
};

const reasonOf = (e: unknown): 'unavailable' | 'quota' | 'error' => {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'QuotaExceededError') return 'quota';
  if ((e as Error | null)?.message === 'unavailable') return 'unavailable';
  return 'error';
};

/** Lists saved files, most recently opened or saved first. Never throws: unreadable storage gives []. */
export async function listSaved(): Promise<SavedMeta[]> {
  try {
    const all = await withStore('readonly', s => request(s.getAll() as IDBRequest<unknown[]>));
    return all.filter(validMeta)
      .map(({ id, key, title, pageCount, origin, fromUrl, savedAt, openedAt }) => ({ id, key, title, pageCount, origin, fromUrl, savedAt, openedAt: openedAt || savedAt }))
      .sort((a, b) => Math.max(b.openedAt, b.savedAt) - Math.max(a.openedAt, a.savedAt));
  } catch {
    return [];
  }
}

export const savedLabel = (m: { title: string; pageCount: number }) =>
  `${m.title} (${m.pageCount.toLocaleString('en-US')} ${m.pageCount === 1 ? 'page' : 'pages'})`;

/** Saves a parsed document. A save with the same key replaces the earlier one. Never throws. */
export async function saveDocument(source: DocumentSource, info: { key: string; origin: string; fromUrl: boolean }): Promise<SaveResult> {
  try {
    const chunks = await Promise.all(source.manifest.chunks.map(c => source.loadChunk(c.id)));
    const now = Date.now();
    return await withStore('readwrite', async store => {
      const same = (await request(store.index('key').getAll(info.key) as IDBRequest<SavedRecord[]>)).filter(validMeta);
      const id = same[0]?.id ?? (crypto.randomUUID ? crypto.randomUUID() : `${now.toString(36)}${Math.random().toString(36).slice(2, 10)}`);
      for (const extra of same.slice(1)) await request(store.delete(extra.id));
      const record: SavedRecord = {
        id, key: info.key, title: source.manifest.title || info.origin || 'Untitled', pageCount: source.manifest.pageCount,
        origin: info.origin, fromUrl: info.fromUrl, savedAt: now, openedAt: now,
        manifest: source.manifest, scrollMap: source.scrollMap, subsectionIndex: source.subsectionIndex, chunks,
      };
      await request(store.put(record));
      return { ok: true as const, id, replaced: same.length > 0 };
    });
  } catch (e) {
    return { ok: false, reason: reasonOf(e) };
  }
}

/** Reopens a saved document as the same kind of source the reader uses for uploads. */
export async function openSaved(id: string): Promise<DocumentSource> {
  let rec: unknown;
  try {
    rec = await withStore('readonly', s => request(s.get(id)));
  } catch {
    throw new Error('Saved files can’t be read on this device right now. Choose the file again on the Upload page.');
  }
  const r = rec as SavedRecord | undefined;
  if (!validMeta(r) || !r.manifest || !Array.isArray(r.scrollMap) || !Array.isArray(r.subsectionIndex) || !Array.isArray(r.chunks)) {
    throw new Error('That saved file is no longer on this device. Choose it again on the Upload page.');
  }
  withStore('readwrite', s => request(s.put({ ...r, openedAt: Date.now() }))).catch(() => { /* ordering only */ });
  return { manifest: r.manifest, scrollMap: r.scrollMap, subsectionIndex: r.subsectionIndex, loadChunk: memoryLoader(r.chunks) };
}

export async function savedMeta(id: string): Promise<SavedMeta | null> {
  return (await listSaved()).find(m => m.id === id) ?? null;
}

export async function removeSaved(id: string): Promise<boolean> {
  try { await withStore('readwrite', s => request(s.delete(id))); return true; } catch { return false; }
}

/** Keys for telling re-uploads and re-loads apart. */
export const fileKey = (f: File) => `file:${f.name}:${f.size}`;
export const urlKey = (href: string) => { try { const u = new URL(href.trim()); u.hash = ''; return `url:${u.href}`; } catch { return `url:${href.trim()}`; } };
