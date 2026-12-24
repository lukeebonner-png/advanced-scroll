/** Pre-parsed previews: three small JSON files up front, content chunks on demand. */
import type { Chunk, DocumentManifest, DocumentSource, ScrollEntry, SubsectionEntry } from './schema';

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
