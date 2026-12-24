/** The shipped previews, and the one document parsed in this tab. */
import type { DocumentSource } from '../engine/schema';
import { clearPage } from './place';
import { fetchSource } from '../engine/source';
import { isSavedId, openSaved, SAVED_PREFIX } from './saved';

/** Page counts as each preview's manifest gives them (tests/previews.test.ts holds the two together). */
const SHIPPED = [
  { id: 'cfr-title-26', short: 'Title 26 CFR', pages: 18280 },
  { id: 'federalist', short: 'Federalist Papers', pages: 550 },
  { id: 'moby-dick', short: 'Moby-Dick', pages: 608 },
  { id: 'kjv', short: 'King James Bible', pages: 1704 },
  { id: 'asv', short: 'American Standard Version', pages: 1436 },
  { id: 'usc-title-26', short: 'U.S. Code Title 26', pages: 4213 },
  { id: 'usc-title-26-subtitle-a', short: 'Title 26, Subtitle A', pages: 2540 },
] as const;

/** Shortest first. */
export const PREVIEWS = [...SHIPPED].sort((a, b) => a.pages - b.pages);
/** The one selected in the Home Document dropdown on load. */
export const DEFAULT_PREVIEW = 'usc-title-26';
export const previewLabel = (p: { short: string; pages: number }) => `${p.short} (${p.pages.toLocaleString('en-US')} ${p.pages === 1 ? 'page' : 'pages'})`;

let uploaded: DocumentSource | null = null;
export const setUploaded = (s: DocumentSource) => { uploaded = s; cache.delete('upload'); clearPage('upload'); };
export const getUploaded = () => uploaded;

const cache = new Map<string, Promise<DocumentSource>>();

export function openDocument(id: string): Promise<DocumentSource> {
  let p = cache.get(id);
  if (!p) {
    p = isSavedId(id) ? openSaved(id.slice(SAVED_PREFIX.length)) : id === 'upload'
      ? uploaded ? Promise.resolve(uploaded) : Promise.reject(new Error('That file is no longer in memory. Imports are never stored; choose it again.'))
      : fetchSource(id);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}
