/** Real progress of opening a preview: bytes actually received, files actually parsed, the scroll model
 *  actually built and the opening pages actually painted. Nothing here advances on a timer.
 *
 *  Work is counted in decoded bytes. Downloading a byte counts once; turning the three index files into
 *  objects (JSON.parse) and building the scroll model each count as much again as the index bytes, which is
 *  about how the measured time splits on Title 26 CFR on a slow phone over a slow network. Opening-page
 *  chunks count their bytes once downloaded and again once parsed. */

export type Stage = 'index' | 'outline' | 'prepare' | 'pages' | 'ready' | 'error';

export const STAGE_LABEL: Record<Stage, string> = {
  index: 'Loading document index',
  outline: 'Loading outline and sections',
  prepare: 'Preparing scroll map',
  pages: 'Loading opening pages',
  ready: 'Ready',
  error: 'Could not open this document',
};

export interface ProgressSnapshot {
  /** 0–100, whole number, never decreasing, 100 only once the reader is painted. */
  percent: number;
  stage: Stage;
  label: string;
  /** decoded bytes received so far, and the decoded total once every file's size is known */
  loadedBytes: number;
  totalBytes: number | null;
  /** decoded size of the index files, known from the start for shipped previews */
  indexBytes?: number | null;
  filesDone: number;
  filesTotal: number | null;
  error?: string;
}

interface FileState { size: number | null; received: number; done: boolean; kind: 'index' | 'chunk' }

/** Weight of each CPU stage (parsing the index files, building the model), in index bytes. */
export const CPU_STAGE_WEIGHT = 1;

export class PreviewProgress {
  private files = new Map<string, FileState>();
  private indexListed = false;
  /** false until it is known which chunks the opening window needs */
  private chunksListed = false;
  private parsed = new Set<string>();
  private chunksParsed = new Set<string>();
  private modelBuilt = false;
  private painted = false;
  private error: string | undefined;
  private last = 0;
  private listeners = new Set<(s: ProgressSnapshot) => void>();
  /** room kept for the opening chunks until they are known */
  private chunkReserve = 0;

  subscribe(fn: (s: ProgressSnapshot) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { const s = this.snapshot(); for (const fn of this.listeners) fn(s); }

  /** The index files, with their decoded sizes (null when unknown). */
  expectIndex(files: Record<string, number | null>, chunkReserve = 0) {
    for (const [k, size] of Object.entries(files)) this.files.set(k, { size, received: 0, done: false, kind: 'index' });
    this.indexListed = true;
    this.chunkReserve = chunkReserve;
    this.emit();
  }
  /** The chunks the opening window needs, with decoded sizes (null when unknown). */
  expectChunks(files: Record<string, number | null>) {
    for (const [k, size] of Object.entries(files)) if (!this.files.has(k)) this.files.set(k, { size, received: 0, done: false, kind: 'chunk' });
    this.chunksListed = true;
    this.emit();
  }
  /** No network: the document is already in memory (an upload or a saved file). */
  expectLocal() { this.local = true; this.indexListed = true; this.chunksListed = true; this.emit(); }
  /** The in-memory document has been read (IndexedDB or memory). */
  localLoaded() { this.localRead = true; this.emit(); }
  private local = false;
  private localRead = false;

  received(key: string, bytes: number) {
    const f = this.files.get(key);
    if (!f || f.done || this.error) return;
    f.received += bytes;
    this.emit();
  }
  downloaded(key: string) {
    const f = this.files.get(key);
    if (!f) return;
    f.done = true;
    if (f.size == null) f.size = f.received; else f.received = f.size;
    this.emit();
  }
  parsedIndex(key: string) { this.parsed.add(key); this.emit(); }
  parsedChunk(key: string) { this.chunksParsed.add(key); this.emit(); }
  builtModel() { this.modelBuilt = true; this.emit(); }
  paintedReader() { this.painted = true; this.emit(); }
  fail(message: string) { this.error = message; this.emit(); }

  snapshot(): ProgressSnapshot {
    const all = [...this.files.entries()];
    const index = all.filter(([, f]) => f.kind === 'index');
    const chunks = all.filter(([, f]) => f.kind === 'chunk');
    const known = all.every(([, f]) => f.size != null);
    const sizeOf = (f: FileState) => f.size ?? 0;
    // a file still arriving counts what arrived, never more than its size
    const got = (f: FileState) => f.done ? sizeOf(f) : f.size != null ? Math.min(f.received, f.size * 0.999) : f.received;
    const indexBytes = index.reduce((a, [, f]) => a + sizeOf(f), 0);

    let total: number, done: number;
    if (this.local) {
      // no network: three real steps, each counted when it has actually happened
      total = 3;
      done = (this.localRead ? 1 : 0) + (this.modelBuilt ? 1 : 0);
    } else if (!known || !this.indexListed) {
      // some size unknown: count files instead of bytes
      const n = index.length || 3;
      const chunkCount = this.chunksListed ? chunks.length : 1;
      total = n * (1 + 2 * CPU_STAGE_WEIGHT) + chunkCount * 2 + 1;
      done = 0;
      for (const [k, f] of index) {
        done += f.done ? 1 : f.size ? Math.min(f.received / f.size, 0.999) : 0;
        if (this.parsed.has(k)) done += CPU_STAGE_WEIGHT;
      }
      if (this.modelBuilt) done += n * CPU_STAGE_WEIGHT;
      for (const [k, f] of chunks) {
        done += f.done ? 1 : f.size ? Math.min(f.received / f.size, 0.999) : 0;
        if (this.chunksParsed.has(k)) done += 1;
      }
    } else {
      const chunkBytes = this.chunksListed ? chunks.reduce((a, [, f]) => a + sizeOf(f), 0) : this.chunkReserve;
      const paint = Math.max(1, indexBytes * 0.01);
      total = indexBytes * (1 + 2 * CPU_STAGE_WEIGHT) + chunkBytes * 2 + paint;
      done = 0;
      for (const [k, f] of index) {
        done += got(f);
        if (this.parsed.has(k)) done += sizeOf(f) * CPU_STAGE_WEIGHT;
      }
      if (this.modelBuilt) done += indexBytes * CPU_STAGE_WEIGHT;
      for (const [k, f] of chunks) {
        done += got(f);
        if (this.chunksParsed.has(k)) done += sizeOf(f);
      }
    }

    let raw = total > 0 ? (done / total) * 100 : 0;
    if (!this.painted) raw = Math.min(raw, 99);
    let percent = Math.max(this.last, Math.min(100, Math.floor(raw)));
    if (this.painted) percent = 100;
    if (this.error) percent = this.last;
    this.last = percent;

    let stage: Stage;
    const manifest = this.files.get('manifest');
    if (this.error) stage = 'error';
    else if (this.painted) stage = 'ready';
    else if (!this.indexListed || (manifest && !manifest.done)) stage = 'index';
    else if (this.local) stage = 'prepare';
    else if (index.some(([, f]) => !f.done)) stage = 'outline';
    else if (!this.modelBuilt || index.some(([k]) => !this.parsed.has(k))) stage = 'prepare';
    else stage = 'pages';

    const loadedBytes = all.reduce((a, [, f]) => a + (f.done ? sizeOf(f) : f.received), 0);
    const totalBytes = known && this.indexListed && this.chunksListed && all.length ? all.reduce((a, [, f]) => a + sizeOf(f), 0) : null;
    return {
      percent, stage, label: STAGE_LABEL[stage], loadedBytes, totalBytes,
      indexBytes: known && index.length ? index.reduce((a, [, f]) => a + sizeOf(f), 0) : null,
      filesDone: all.filter(([, f]) => f.done).length,
      filesTotal: this.indexListed && this.chunksListed && all.length ? all.length : null,
      ...(this.error ? { error: this.error } : {}),
    };
  }
}

/** Lets the browser paint between two pieces of main-thread work. */
export function yieldToPaint(): Promise<void> {
  return new Promise(resolve => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 0);
  });
}

export function formatBytes(n: number): string {
  if (n < 1e6) return Math.max(0, Math.round(n / 1e3)) + ' KB';
  return (n / 1e6).toFixed(1) + ' MB';
}
