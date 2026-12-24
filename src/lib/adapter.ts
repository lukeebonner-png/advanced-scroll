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

/** The most ranges the map merges divisions into. */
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

/** Models built ahead of the reader (while the Preview loading bar shows), reused by the reader once. */
const prepared = new WeakMap<object, { narrow: boolean; lines: number; model: Model }>();
export function rememberModel(scrollMap: object, narrow: boolean, lines: number, model: Model) { prepared.set(scrollMap, { narrow, lines, model }); }
export function takeModel(scrollMap: object, narrow: boolean, lines: number): Model | undefined {
  const hit = prepared.get(scrollMap);
  if (!hit || hit.narrow !== narrow || hit.lines !== lines) return undefined;
  prepared.delete(scrollMap);
  return hit.model;
}

export function buildModel(scrollMap: readonly ScrollEntry[], index: readonly SubsectionEntry[], pageCount: number, docTitle: string, narrow = false, lines = DEFAULT_LINES): Model {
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

  nameParts(units, pageCount, docTitle, narrow, scrollMap, lines);
  return { units, titles, headings, outline, starts: scrollMap.map(s => s.scrollRatio * pageCount) };
}

// ---------------------------------------------------------------- the edge map's partitions
/** Lines of names the map holds, by the height of the screen: a line and its gap are about 21px,
 *  and a fifth is left free so the names are not packed edge to edge. */
export const mapLines = (height: number) => Math.max(8, Math.floor(((height - 56) / 21) * 0.8));
/** A 390×844 phone. */
export const DEFAULT_LINES = 28;
/** Characters on one line of the map: a third of a phone, or of a wide screen. */
const perLine = (narrow: boolean) => (narrow ? 12 : 44);
const linesFor = (name: string, narrow: boolean) => Math.max(1, Math.ceil(name.length / perLine(narrow)));

interface Division { key: string; name: string }
interface Run { div: Division; units: Unit[]; pages: number }

const KIND = /^\[?(subchapter|subpart|subtitle|chapter|part|book|title|volume|division|article|canto|letter|lecture|essay|federalist|section)\b\.?/i;
const kindOf = (heading: string) => KIND.exec(heading)?.[1].toLowerCase() ?? null;
const ABBREVIATED: Record<string, string> = { subchapter: 'Subch.', chapter: 'Ch.', section: 'Sec.', division: 'Div.' };

/** The short name of a division heading: "Chapter 12", "Subch. B", "Epilogue". */
function shortHeading(heading: string, narrow: boolean): string {
  const numbered = /^\[?(\p{L}+\.?)\s+(?:No\.?\s*)?(\d+[A-Z]{0,2}|[IVXLC]+|[A-Z])\b/u.exec(heading);
  if (numbered && kindOf(heading)) {
    const word = numbered[1].charAt(0).toUpperCase() + numbered[1].slice(1).toLowerCase();
    return ((narrow && ABBREVIATED[numbered[1].toLowerCase()]) || word) + ' ' + numbered[2];
  }
  const head = heading.split(/\s*(?:—|--|:|\.\s)/)[0].replace(/[.;,]+$/, '');
  return head.length > 28 ? head.slice(0, 27).trimEnd() + '…' : head;
}

/** Where a designator falls in its numbering: 2 and "2A" by number, "C" by letter. */
function ordinalOf(heading: string): number | null {
  const d = /^\[?\p{L}+\.?\s+(?:No\.?\s*)?(\d+|[A-Z]\b)/u.exec(heading)?.[1];
  if (!d) return null;
  return /\d/.test(d) ? Number(d) : d.charCodeAt(0) - 64;
}

/** A group's name on the map: its number without the title or bracketed contents after it, unless
 *  two groups would then read alike. */
function groupNames(groups: readonly string[], narrow: boolean): Map<string, string> {
  const cut = (g: string) => {
    const name = (narrow ? short(g) : g).replace(/\s*\(.*\)\s*$/, '') || g;
    return narrow ? name.replace(/^subchapter(?= )/i, 'Subch.') : name;
  };
  const counts = new Map<string, number>();
  for (const g of new Set(groups)) counts.set(cut(g), (counts.get(cut(g)) ?? 0) + 1);
  return new Map(groups.map(g => [g, counts.get(cut(g))! > 1 ? (narrow ? short(g) : g) : cut(g)]));
}

/** One name for a stretch of divisions; "Chapters 1–9" where both ends are numbers of one kind. */
function rangeName(a: string, b: string): string {
  const x = /^(\S+) (\S+)$/.exec(a), y = /^(\S+) (\S+)$/.exec(b);
  if (x && y && x[1].toLowerCase() === y[1].toLowerCase() && /^(\d+[A-Z]{0,2}|[IVXLC]+|[A-Z])$/i.test(x[2]) && /^(\d+[A-Z]{0,2}|[IVXLC]+|[A-Z])$/i.test(y[2])) {
    const kind = /^chapter$/i.test(x[1]) ? 'Chapters' : /^book$/i.test(x[1]) ? 'Books' : x[1];
    return kind + ' ' + x[2] + '–' + y[2];
  }
  return a + ' – ' + b;
}

const pagesOf = (units: readonly Unit[]) => units.reduce((n, u) => n + u.end - u.start + 1, 0);

function runsOf(units: readonly Unit[], divs: readonly Division[]): Run[] {
  const runs: Run[] = [];
  units.forEach((u, i) => {
    const last = runs[runs.length - 1], pages = u.end - u.start + 1;
    if (last && last.div.key === divs[i].key) { last.units.push(u); last.pages += pages; }
    else runs.push({ div: divs[i], units: [u], pages });
  });
  return runs;
}

/** Divisions read from the headings, for a document (or one huge part of it) that has no groups to
 *  go by: the outermost kind of numbered part that cuts it usefully, with the other headings at or
 *  above that depth. Null when there is nothing to cut at. */
function headingDivisions(units: readonly Unit[], scrollMap: readonly ScrollEntry[], narrow: boolean): Division[] | null {
  const heads: { unit: number; heading: string; level: number }[] = [];
  units.forEach((u, unit) => {
    for (let i = u.from; i <= u.to; i++) if (scrollMap[i].heading) heads.push({ unit, heading: scrollMap[i].heading, level: scrollMap[i].level });
  });
  const kinds = [...new Set(heads.map(h => kindOf(h.heading)).filter((k): k is string => !!k))];
  const total = pagesOf(units);
  let chosen: typeof heads | null = null;
  for (const kind of kinds) {
    const own = heads.filter(h => kindOf(h.heading) === kind);
    if (own.length < 3) continue;
    const level = Math.min(...own.map(h => h.level));
    // the other headings at that depth or above count once the numbering has begun
    const from = heads.indexOf(own[0]);
    const bounds = heads.filter((h, i) => kindOf(h.heading) === kind || (i > from && h.level <= level && (!kindOf(h.heading) || kinds.indexOf(kindOf(h.heading)!) < kinds.indexOf(kind))));
    // a numbering that starts over sits under a later part, and would read as a step backwards
    let last = 0;
    chosen = bounds.filter(h => {
      if (kindOf(h.heading) !== kind) return true;
      const n = ordinalOf(h.heading);
      if (n === null) return true;
      if (n < last) return false;
      last = n;
      return true;
    });
    const ends = [...chosen.slice(1).map(h => units[h.unit].start), units[units.length - 1].end + 1];
    if (Math.max(...chosen.map((h, i) => ends[i] - units[h.unit].start)) <= total / 2) break;
  }
  if (!chosen) {
    for (const level of [...new Set(heads.map(h => h.level))].sort((a, b) => a - b)) {
      const at = heads.filter(h => h.level <= level);
      if (at.length >= 3) { chosen = at; break; }
    }
  }
  if (!chosen) return null;
  const starts = new Map<number, Division>();
  chosen.forEach((h, i) => { if (!starts.has(h.unit)) starts.set(h.unit, { key: 'h' + i, name: shortHeading(h.heading, narrow) }); });
  let cur: Division = { key: 'front', name: 'Front matter' };
  return units.map((_, i) => (cur = starts.get(i) ?? cur));
}

/** Neighbours joined until there are at most about this many, each of like length. */
function merge(runs: readonly Run[], most: number): void {
  const each = runs.reduce((n, r) => n + r.pages, 0) / most;
  for (let i = 0; i < runs.length;) {
    let j = i, pages = runs[i].pages;
    // the opening pages keep their own name, however short
    while (runs[i].div.key !== 'front' && j + 1 < runs.length && pages < each) pages += runs[++j].pages;
    const name = i === j ? runs[i].div.name : rangeName(runs[i].div.name, runs[j].div.name);
    for (let k = i; k <= j; k++) for (const u of runs[k].units) u.part = name;
    i = j + 1;
  }
}

/** What the map calls each stretch. The document's own top divisions are named one by one while
 *  their names fit the screen; more than that are merged into ranges. Where there are no divisions,
 *  or one holds over half the document, it is cut at the headings inside. */
export function nameParts(units: Unit[], pageCount: number, docTitle: string, narrow: boolean, scrollMap: readonly ScrollEntry[] = [], lines = DEFAULT_LINES): void {
  const names = groupNames(units.flatMap(u => (u.group ? [u.group] : [])), narrow);
  let divs: Division[];
  if (units.every(u => !u.group)) {
    const found = headingDivisions(units, scrollMap, narrow);
    if (!found) { for (const u of units) u.part = docTitle; return; }
    divs = found;
  } else divs = units.map(u => (u.group ? { key: 'g' + u.group, name: names.get(u.group)! } : { key: 'front', name: 'Front matter' }));
  let runs = runsOf(units, divs);
  const cost = (rs: readonly Run[]) => rs.reduce((n, r) => n + linesFor(r.div.name, narrow), 0);
  const name = (rs: readonly Run[]) => { for (const r of rs) for (const u of r.units) u.part = r.div.name; };

  // one huge part: cut it, in the room the others leave
  const huge = runs.find(r => r.pages > pageCount / 2);
  if (huge && huge.div.key.startsWith('g') && runs.length > 1) {
    const others = runs.filter(r => r !== huge);
    const room = Math.min(MAX_PARTS, lines - cost(others));
    const inner = room >= 3 ? headingDivisions(huge.units, scrollMap, narrow) : null;
    if (inner && cost(others) <= lines) {
      const first = inner[0].key;
      // the part keeps its own name on its first piece
      const pieces = runsOf(huge.units, inner.map(d => ({ key: d.key, name: d.key === first ? huge.div.name : d.name })));
      if (pieces.length > 1) {
        name(others);
        merge(pieces, room);
        return;
      }
    }
  }
  // names of one line each may also use the margin kept free, so a short phone still lists them all
  if (cost(runs) <= lines || (cost(runs) === runs.length && runs.length <= lines * 1.25)) { name(runs); return; }
  // too many to name each: as many ranges as fit, a range taking about two lines on a phone
  // a range is named by its ends, so their titles are left off
  runs = runsOf(units, divs.map(d => ({ key: d.key, name: short(d.name) })));
  merge(runs, Math.max(2, Math.min(MAX_PARTS, Math.floor(lines / (narrow ? 2 : 1)))));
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
