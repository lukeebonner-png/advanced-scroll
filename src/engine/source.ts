/** Pre-parsed previews: three small JSON files up front, content chunks on demand. */
import type { Chunk, DocumentManifest, DocumentSource, ScrollEntry, SubsectionEntry } from './schema';
import { PREVIEW_SIZES } from '../lib/previewSizes';
import { PreviewProgress, yieldToPaint } from '../lib/previewProgress';

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  return r.json() as Promise<T>;
}

export async function fetchSource(docId: string, base = 'previews'): Promise<DocumentSource> {
  const root = `${base}/${encodeURIComponent(docId)}`;
  const [manifest, scrollMap, subsectionIndex] = await Promise.all([
    json<DocumentManifest>(`${root}/manifest.json`),
    json<ScrollEntry[]>(`${root}/scroll-map.json`),
    json<SubsectionEntry[]>(`${root}/subsection-index.json`),
  ]);
  const paths = new Map(manifest.chunks.map(c => [c.id, c.path]));
  return { manifest, scrollMap, subsectionIndex, loadChunk: id => json<Chunk>(`${root}/${paths.get(id)}`) };
}

/** Downloads one file, counting the decoded bytes as they arrive, and returns its text unparsed.
 *  The browser hands over decoded bytes, while Content-Length (when present) counts compressed bytes,
 *  so totals come from the known file sizes instead. */
async function streamedText(url: string, key: string, progress: PreviewProgress): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  let bytes: Uint8Array;
  if (r.body && typeof r.body.getReader === 'function') {
    const reader = r.body.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      total += value.byteLength;
      progress.received(key, value.byteLength);
    }
    bytes = new Uint8Array(total);
    let at = 0;
    for (const p of parts) { bytes.set(p, at); at += p.byteLength; }
  } else {
    bytes = new Uint8Array(await r.arrayBuffer());
    progress.received(key, bytes.byteLength);
  }
  progress.downloaded(key);
  return new TextDecoder().decode(bytes);
}

/** Parses one downloaded file as its own step, after letting the bar paint the step before. */
async function parseStep<T>(text: Promise<string> | string, key: string, progress: PreviewProgress, chunk = false): Promise<T> {
  const t = await text;
  await yieldToPaint();
  const value = JSON.parse(t) as T;
  if (chunk) progress.parsedChunk(key); else progress.parsedIndex(key);
  await yieldToPaint();
  return value;
}

export interface PreparedPreview {
  source: DocumentSource;
  manifest: DocumentManifest;
  scrollMap: ScrollEntry[];
  subsectionIndex: SubsectionEntry[];
  preload(id: string): Promise<Chunk>;
  sizes?: { chunks: Record<string, number> };
}

/** Loads a preview's index files with progress, parsing each one after letting the bar paint. */
export async function fetchPreviewIndex(docId: string, progress: PreviewProgress, base = 'previews'): Promise<PreparedPreview> {
  const root = `${base}/${encodeURIComponent(docId)}`;
  const sizes = PREVIEW_SIZES[docId];
  const chunkSizes = sizes ? Object.values(sizes.chunks).sort((a, b) => a - b) : [];
  // opening a preview loads one or two chunks (measured); reserve two median chunks until they are known
  const reserve = chunkSizes.length ? 2 * chunkSizes[Math.floor(chunkSizes.length / 2)] : 0;
  progress.expectIndex({
    manifest: sizes?.manifest ?? null,
    scrollMap: sizes?.scrollMap ?? null,
    subsectionIndex: sizes?.subsectionIndex ?? null,
  }, reserve);

  // download all three at once, but parse them one at a time, so each parse is its own visible step
  const manifestText = streamedText(`${root}/manifest.json`, 'manifest', progress);
  const mapText = streamedText(`${root}/scroll-map.json`, 'scrollMap', progress);
  const subText = streamedText(`${root}/subsection-index.json`, 'subsectionIndex', progress);
  // keep rejections handled if the page is left mid-load
  for (const p of [manifestText, mapText, subText]) p.catch(() => {});

  const manifest = await parseStep<DocumentManifest>(manifestText, 'manifest', progress);
  const scrollMap = await parseStep<ScrollEntry[]>(mapText, 'scrollMap', progress);
  const subsectionIndex = await parseStep<SubsectionEntry[]>(subText, 'subsectionIndex', progress);

  const paths = new Map(manifest.chunks.map(c => [c.id, c.path]));
  const loaded = new Map<string, Promise<Chunk>>();
  const source: DocumentSource = {
    manifest, scrollMap, subsectionIndex,
    loadChunk(id) {
      let p = loaded.get(id);
      if (!p) {
        const path = paths.get(id);
        p = path ? json<Chunk>(`${root}/${path}`) : Promise.reject(new Error(`Unknown part ${id}`));
        loaded.set(id, p);
        p.catch(() => loaded.delete(id));
      }
      return p;
    },
  };
  const preloaded = new Map<string, Chunk>();
  const plain = source.loadChunk;
  source.loadChunk = id => { const c = preloaded.get(id); return c ? Promise.resolve(c) : plain(id); };
  const preload = async (id: string) => {
    const key = `chunk:${id}`;
    const path = paths.get(id);
    if (!path) throw new Error(`Unknown part ${id}`);
    const value = await parseStep<Chunk>(streamedText(`${root}/${path}`, key, progress), key, progress, true);
    preloaded.set(id, value);
    return value;
  };
  return { source, manifest, scrollMap, subsectionIndex, preload, sizes };
}

