/** The shipped previews, as scripts/parse_docs.py and scripts/build_cfr26.py wrote them. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Chunk, ScrollEntry, SubsectionEntry } from '../src/engine/schema';
import { PREVIEWS } from '../src/lib/documents';
import { validateNative } from '../src/parsers/json';

const read = <T>(path: string) => JSON.parse(readFileSync(`public/previews/${path}`, 'utf8')) as T;

describe.each([['kjv', 1704], ['asv', 1436], ['federalist', 550], ['cfr-title-26', 18280], ['usc-title-26', 4213], ['usc-title-26-subtitle-a', 2540], ['moby-dick', 608]] as const)('%s', (id, pages) => {
  it('is a valid document with a page on every entry', () => {
    const manifest = read<{ pageCount: number; sectionCount: number; entryCount: number; chunks: { id: string; path: string }[] }>(`${id}/manifest.json`);
    const scrollMap = read<ScrollEntry[]>(`${id}/scroll-map.json`);
    const subsectionIndex = read<SubsectionEntry[]>(`${id}/subsection-index.json`);
    const sections = manifest.chunks.flatMap(c => read<Chunk>(`${id}/${c.path}`).sections);
    validateNative({ manifest, scrollMap, subsectionIndex, sections });
    expect(manifest.pageCount).toBe(pages);
    expect(sections).toHaveLength(manifest.sectionCount);
    expect(subsectionIndex).toHaveLength(manifest.entryCount);
    expect(subsectionIndex.every(e => e.label && e.pageLabel)).toBe(true);
  });
});

it('lists the previews shortest first, with the manifests’ page counts', () => {
  for (const p of PREVIEWS) expect(read<{ pageCount: number }>(`${p.id}/manifest.json`).pageCount).toBe(p.pages);
  expect(PREVIEWS.map(p => p.pages)).toEqual([550, 608, 1436, 1704, 2540, 4213, 18280]);
});
