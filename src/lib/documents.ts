/** The shipped previews, and the one document parsed in this tab. */
import type { DocumentSource } from '../engine/schema';
import { fetchSource } from '../engine/source';

export const PREVIEWS = [
  { id: 'federalist', short: 'Federalist Papers' },
  { id: 'kjv', short: 'King James Bible' },
  { id: 'asv', short: 'American Standard' },
  { id: 'usc-title-26', short: 'U.S. Code Title 26' },
  { id: 'usc-title-26-subtitle-a', short: 'Title 26, Subtitle A' },
] as const;

let uploaded: DocumentSource | null = null;
export const setUploaded = (s: DocumentSource) => { uploaded = s; cache.delete('upload'); };
export const getUploaded = () => uploaded;

const cache = new Map<string, Promise<DocumentSource>>();

export function openDocument(id: string): Promise<DocumentSource> {
  let p = cache.get(id);
  if (!p) {
    p = id === 'upload'
      ? uploaded ? Promise.resolve(uploaded) : Promise.reject(new Error('That file is no longer in memory. Uploads are never stored; choose it again.'))
      : fetchSource(id);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}
