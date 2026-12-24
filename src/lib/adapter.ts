/** This app's side of the scroll engine: a parsed document turned into what PageDisplay reads.
 *
 *  The engine wants sections that each begin on a new page, so their page spans add up to the whole
 *  document. A "unit" is a run of the document's sections from one new page to the next. */
import type { BookOutline, ScrubSection } from '../advanced-scroll';
import type { ScrollEntry, SubsectionEntry } from '../engine/schema';

export interface Unit extends ScrubSection {
  start: number; end: number;
  /** the document's sections in this unit, by index into the scroll map */
  from: number; to: number;
  group: string | null;
  /** the name on the scroll bar's map, where it differs from the group */
  part?: string;
  cost: number;
}

export interface Model {
  units: Unit[];
  /** the magnifier's line for each unit; empty where the unit only carries on the one before */
  titles: Record<string, string>;
  /** the header's name for each unit */
  headings: Record<string, string>;
  outline: BookOutline;
  /** where each of the document's sections starts, in pages from 0 */
  starts: number[];
}

/** More divisions than this and the map names runs of them. */
export const MAX_PARTS = 14;

export const pageOfRatio = (ratio: number, pageCount: number) => Math.min(pageCount, Math.max(1, Math.floor(ratio * pageCount + 1e-7) + 1));

/** The unit holding a page (1-based). */
export function unitAt(units: readonly Unit[], page: number): number {
  let lo = 0, hi = units.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (units[mid].start <= page) lo = mid; else hi = mid - 1;
  }
  return lo;
}

const short = (name: string) => name.split(' — ')[0];

export function buildModel(scrollMap: readonly ScrollEntry[], index: readonly SubsectionEntry[], pageCount: number, docTitle: string, narrow = false): Model {
  const units: Unit[] = [];
  scrollMap.forEach((s, i) => {
    const page = pageOfRatio(s.scrollRatio, pageCount);
    const last = units[units.length - 1];
    if (!last || page > last.start) {
      if (last) last.end = page - 1;
      units.push({ id: `u${units.length}`, start: last ? page : 1, end: pageCount, from: i, to: i, group: s.group ?? null, cost: s.renderCost });
    } else {
      last.to = i;
      last.cost += s.renderCost;
      last.group ??= s.group ?? null;
    }
  });

  const titles: Record<string, string> = {};
  const headings: Record<string, string> = {};
  let carried = docTitle;
  for (const u of units) {
    let own = '';
    for (let i = u.from; i <= u.to; i++) {
      const h = scrollMap[i].heading;
      if (h) { own ||= h; carried = h; }
    }
    titles[u.id] = own.toLowerCase();
    headings[u.id] = own || carried;
  }

  const outline: BookOutline = {};
  const groups = new Set(units.map(u => u.group?.toLowerCase()));
  for (const e of index) {
    const u = units[unitAt(units, e.pageIndex + 1)];
    if (!u) continue;
    const t = e.label.toLowerCase();
    if (t === titles[u.id] || (e.level === 0 && groups.has(t))) continue;
    (outline[u.id] ??= []).push({ p: String(e.pageIndex + 1), t, l: e.level <= 2 ? 1 : 2 });
  }

  nameParts(units, pageCount, docTitle, narrow);
  return { units, titles, headings, outline, starts: scrollMap.map(s => s.scrollRatio * pageCount) };
}

/** What the map calls each stretch: the document's own divisions, merged into runs when there are too
 *  many to read, and cut to their short names on a narrow screen. */
export function nameParts(units: Unit[], pageCount: number, docTitle: string, narrow: boolean): void {
  if (units.every(u => !u.group)) { for (const u of units) u.part = docTitle; return; }
  const runs: { group: string | null; units: Unit[]; pages: number }[] = [];
  for (const u of units) {
    const last = runs[runs.length - 1];
    if (last && last.group === u.group) { last.units.push(u); last.pages += u.end - u.start + 1; }
    else runs.push({ group: u.group, units: [u], pages: u.end - u.start + 1 });
  }
  const label = (g: string | null) => (g == null ? 'Front matter' : narrow ? short(g) : g);
  if (runs.length <= MAX_PARTS) {
    if (narrow) for (const u of units) if (u.group) u.part = short(u.group);
    return;
  }
  const each = pageCount / MAX_PARTS;
  for (let i = 0; i < runs.length;) {
    let j = i, pages = runs[i].pages;
    while (j + 1 < runs.length && pages < each) pages += runs[++j].pages;
    const name = i === j ? label(runs[i].group) : `${label(runs[i].group)} – ${label(runs[j].group)}`;
    for (let k = i; k <= j; k++) for (const u of runs[k].units) u.part = name;
    i = j + 1;
  }
}

/** The page rules inside a unit: for each block of each section, the page to mark before it (or 0).
 *  A unit is marked with its own first page at its top, so only later pages are returned here. */
export function pageBreaks(blockLengths: readonly number[][], sectionStarts: readonly number[], sectionEnds: readonly number[], unit: { start: number; end: number }): number[][] {
  let last = unit.start;
  return blockLengths.map((lengths, k) => {
    const total = lengths.reduce((a, b) => a + b, 0) || 1;
    const a = sectionStarts[k], b = sectionEnds[k];
    let seen = 0;
    return lengths.map(len => {
      const page = Math.min(unit.end, Math.floor(a + (seen / total) * Math.max(0, b - a) + 1e-7) + 1);
      seen += len;
      if (page <= last) return 0;
      last = page;
      return page;
    });
  });
}
