/** The preview documents as this app hands them to the scroll engine. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildScrub } from '../src/advanced-scroll/pageScrub';
import { buildRail } from '../src/advanced-scroll/pageRail';
import type { DocumentManifest, ScrollEntry, SubsectionEntry } from '../src/engine/schema';
import { buildModel, pageBreaks, unitAt, DEFAULT_LINES } from '../src/lib/adapter';
import { PREVIEWS } from '../src/lib/documents';

const read = <T>(path: string) => JSON.parse(readFileSync(`public/previews/${path}`, 'utf8')) as T;

describe.each(PREVIEWS.map(p => p.id))('%s', id => {
  const m = read<DocumentManifest>(`${id}/manifest.json`);
  const scrollMap = read<ScrollEntry[]>(`${id}/scroll-map.json`);
  const model = buildModel(scrollMap, read<SubsectionEntry[]>(`${id}/subsection-index.json`), m.pageCount, m.title);
  it('gives the bar every page exactly once', () => {
    expect(buildScrub(model.units).total).toBe(m.pageCount);
    expect(model.units[0].start).toBe(1);
    expect(model.units.at(-1)!.end).toBe(m.pageCount);
  });
  it('keeps every section, in order', () => {
    expect(model.units[0].from).toBe(0);
    expect(model.units.at(-1)!.to).toBe(scrollMap.length - 1);
    for (let i = 1; i < model.units.length; i++) expect(model.units[i].from).toBe(model.units[i - 1].to + 1);
  });
  it('finds the unit holding a page', () => {
    const u = model.units[unitAt(model.units, Math.ceil(m.pageCount / 2))];
    expect(u.start).toBeLessThanOrEqual(Math.ceil(m.pageCount / 2));
    expect(u.end).toBeGreaterThanOrEqual(Math.ceil(m.pageCount / 2));
  });
  it('keeps the map readable: no more names than the screen has lines for', () => {
    expect(buildRail(model.units).parts.length).toBeLessThanOrEqual(DEFAULT_LINES);
  });
});

describe('page marks inside a unit', () => {
  it('marks each later page once and never past the unit', () => {
    expect(pageBreaks([[10, 10, 10, 10]], [0], [4], { start: 1, end: 3 })).toEqual([[0, 2, 3, 0]]);
  });
});

describe('the map on a narrow screen', () => {
  it('uses short division names', () => {
    const scrollMap = read<ScrollEntry[]>('usc-title-26/scroll-map.json');
    const model = buildModel(scrollMap, [], 4213, 't', true);
    expect(buildRail(model.units).parts.map(p => p.name)).toContain('Subtitle E');
  });
});
