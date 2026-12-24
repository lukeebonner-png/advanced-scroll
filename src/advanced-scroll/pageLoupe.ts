/** The scroll bar's magnifier: the part of the book you are in, drawn larger beside the bar. Its
 *  sections each take one line, and the section you are in opens to fill the rest, as a ruler of its
 *  own pages with the book's headings set at their pages. Pure layout in px; the drawing lives in
 *  PageDisplay. */
import { pageOrdinal } from './pageScrub';
import type { OutlineEntry } from './outline';

export interface LoupeSection { id: string; start: number | string; end: number | string }
export interface LoupeRow { id: string; first: string; last: string; top: number; height: number; open: boolean }
export interface LoupeMark { p: string; t: string; l: 1 | 2; y: number; here: boolean }
export interface Loupe {
  rows: LoupeRow[];
  /** The body's whole height: the size asked for, or more where the names need it. */
  height: number;
  /** The open section's ruler, top and bottom (px from the loupe body's top). */
  ruler: { top: number; bottom: number };
  marks: LoupeMark[];
  /** Page ticks along the open section's ruler, and how many pages each stands for. */
  ticks: number[]; step: number;
  /** Where the page you are on sits on the ruler, or null when it is not in the open section. */
  here: number | null;
  /** Headings closer than a few px apart (the Psalter): their ticks are drawn finer, and the page ticks give way to them. */
  dense: boolean;
}

export interface LoupeSize {
  /** the body's height (under the part's name), px */ height: number;
  /** a closed section's line */ row: number;
  /** the open section's own name line, above its ruler */ head: number;
  /** the least the open section may take */ minOpen?: number;
  /** sections' names as measured: `id` closed, `open:id` open (they are never cut short) */ names?: Record<string, number>;
}

/** The open section always gets at least this much of the body. */
const MIN_OPEN = 120;
const STEPS = [1, 2, 5, 10, 20, 50, 100];

export function buildLoupe(sections: LoupeSection[], openId: string | null, entries: readonly OutlineEntry[], page: string | null, size: LoupeSize): Loupe {
  const open = Math.max(0, sections.findIndex(s => s.id === openId));
  const minOpen = Math.min(size.height, size.minOpen ?? MIN_OPEN);
  // A closed section takes one line, or as many as its name needs: names are never cut short.
  const lineOf = (id: string) => Math.max(size.row, (size.names?.[id] ?? 0) + 4);
  const closed = sections.reduce((t, s, i) => (i === open ? t : t + lineOf(s.id)), 0);
  const openH = Math.max(minOpen, size.height - closed);
  const rows: LoupeRow[] = [];
  let y = 0;
  sections.forEach((s, i) => {
    const h = i === open ? openH : lineOf(s.id);
    rows.push({ id: s.id, first: String(s.start), last: String(s.end), top: y, height: h, open: i === open });
    y += h;
  });
  const o = rows[open];
  const head = Math.max(size.head, (o && size.names?.[`open:${o.id}`] || 0) + 10);
  const ruler = { top: (o?.top ?? 0) + Math.min(head, openH / 2), bottom: (o?.top ?? 0) + openH - 6 };
  const a = pageOrdinal(o?.first ?? '') ?? 0, b = pageOrdinal(o?.last ?? '') ?? a;
  const count = Math.max(1, b - a + 1);
  const span = Math.max(0, ruler.bottom - ruler.top);
  const at = (ord: number) => ruler.top + ((Math.min(b, Math.max(a, ord)) - a + 0.5) / count) * span;
  const per = span / count;
  const step = STEPS.find(k => k * per >= 5) ?? STEPS[STEPS.length - 1];
  const dense = entries.length > 0 && span / entries.length < 4;
  const ticks: number[] = [];
  if (!dense) for (let k = a; k <= b; k += step) ticks.push(at(k));
  const cur = page == null ? null : pageOrdinal(page);
  const inOpen = cur != null && cur >= a && cur <= b;
  let hereIdx = -1;
  const marks: LoupeMark[] = entries.map((e, i) => {
    const ord = pageOrdinal(e.p) ?? a;
    if (inOpen && ord <= cur!) hereIdx = i;
    return { p: e.p, t: e.t, l: e.l, y: at(ord), here: false };
  });
  if (hereIdx >= 0) marks[hereIdx].here = true;
  return { rows, height: y, ruler, marks, ticks, step, here: inOpen ? at(cur!) : null, dense };
}

/** How far (px) to shift the magnified text upward so `focus` (px from the text's top) sits in the
 *  window. 0 when the text fits. Clamped so a scroll never runs past either end: at the top of the
 *  book the first heading rests at the top of the window, at the bottom the last rests at the
 *  bottom, and everywhere else the focus sits in the centre (`bias` 0.5). */
export function loupeOffset(focus: number, view: number, content: number, bias = 0.5): number {
  if (!(view > 0) || !(content > view + 0.5)) return 0;
  return Math.min(content - view, Math.max(0, focus - view * bias));
}

/** The band's offset that puts `focus` at the centre of a window `view` tall. Not clamped: the
 *  reading dot stays centred at the first and last headings too. */
export function loupeCentre(focus: number, view: number): number {
  return focus - Math.max(0, view) / 2;
}

export interface LoupeWindow {
  /** a closed section's line, px */ row: number;
  /** the least the open section's ruler takes */ minBody: number;
  /** the most that ruler takes */ maxBody: number;
  /** px of ruler per heading, before the cap */ per: number;
}

/** The magnified body's height. A short part fills the window it scrolls in; a long one's ruler
 *  grows with its headings (between `minBody` and `maxBody`) so those headings scroll through the
 *  band instead of packing into it. */
export function loupeBodyHeight(closedRows: number, headings: number, view: number, size: LoupeWindow): number {
  const ruler = Math.min(size.maxBody, Math.max(size.minBody, Math.max(0, headings) * size.per));
  const natural = Math.max(0, closedRows) * size.row + ruler;
  return Math.round(view > 0 ? Math.max(view, natural) : natural);
}

/** A heading in the magnifier. Level 0 is a contents division, 1 a section, 2 a title, 3 a heading.
 *  They are spaced by importance, not by how many pages they cover. */
export interface RibbonMark { id: string; t: string; p: string; l: 0 | 1 | 2 | 3; y: number; ord: number }
export interface Ribbon { marks: RibbonMark[]; height: number }

const RIBBON_GAP = [42, 34, 28, 24] as const;
/** The least clear space between one name's box and the next, px. */
export const NAME_GAP = 6;
/** A name's height before it is measured: one line. */
const NAME_H = 16;
const TOP_PAD = 10, BOTTOM_PAD = 8;

export interface RibbonLayout {
  /** each name's top, px from the list's top */ tops: number[];
  /** each heading's centre (the band centres on it), px */ ys: number[];
  /** the list's whole height, px */ height: number;
}

/** One fixed place for every heading, found once from the names' real heights (a long title wraps to
 *  several lines). Headings are spaced by importance, and pushed further apart wherever a wrapped name
 *  needs room, so no name ever touches the next: each box starts at least `gap` px below the one
 *  before. Nothing here depends on where the reader is: the list never changes as it scrolls. */
export function layoutRibbon(marks: readonly { l: number }[], heights: readonly number[], gap = NAME_GAP): RibbonLayout {
  const n = marks.length;
  const h = (i: number) => (heights[i] > 0 ? heights[i] : NAME_H);
  const tops: number[] = new Array(n), ys: number[] = new Array(n);
  let bottom = TOP_PAD - gap, prevY = 0;
  for (let i = 0; i < n; i++) {
    const hi = h(i);
    const want = i === 0 ? TOP_PAD + hi / 2 : prevY + RIBBON_GAP[marks[i - 1].l as 0 | 1 | 2 | 3];
    const y = Math.max(want, bottom + gap + hi / 2);
    tops[i] = y - hi / 2; ys[i] = y;
    prevY = y; bottom = y + hi / 2;
  }
  return { tops, ys, height: Math.max(bottom, TOP_PAD) + BOTTOM_PAD };
}

/** How many of the list's names share a block: the unit they are given or denied boxes in. */
export const NAME_BLOCK = 32;

/** The first and last blocks of names touching `from`..`to` px down the list (both ends rise with the
 *  list, so each is a binary search). Always at least one block, the nearest. */
export function nameBlocks(tops: readonly number[], bottoms: readonly number[], from: number, to: number): [number, number] {
  const last = tops.length - 1;
  let lo = 0, hi = last;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (bottoms[mid] < from) lo = mid + 1; else hi = mid; }
  let a = lo, b = last;
  while (a < b) { const mid = (a + b + 1) >> 1; if (tops[mid] <= to) a = mid; else b = mid - 1; }
  return [lo, a];
}

/** Move the band's headings to the places the measured layout gave them (the frame loop reads them in place). */
export function setRibbonPlaces(marks: { y: number }[], ys: readonly number[]): void {
  for (let i = 0; i < marks.length; i++) marks[i].y = ys[i];
}

/** The whole book's headings, in order, for the magnifier. A division is named once, then each
 *  section, then the headings the book prints inside it. The list is the same wherever you are. */
export function buildRibbon(
  sections: readonly { id: string; start: number | string; end: number | string; group?: string | null }[],
  titles: Record<string, string>,
  outline: Readonly<Record<string, readonly OutlineEntry[]>>,
): Ribbon {
  const marks: RibbonMark[] = [];
  let group: string | null = null;
  const push = (m: Omit<RibbonMark, 'y'>) => { marks.push({ ...m, y: 0 }); };
  for (const s of sections) {
    const g = s.group ?? null;
    const start = pageOrdinal(s.start) ?? 0;
    if (g && g !== group) { push({ id: s.id, t: g, p: String(s.start), l: 0, ord: start }); group = g; }
    // An empty title is a stretch that carries on the one before: it gets no line of its own.
    if (titles[s.id] !== '') push({ id: s.id, t: titles[s.id] ?? s.id, p: String(s.start), l: 1, ord: start });
    for (const e of outline[s.id] ?? []) {
      push({ id: s.id, t: e.t, p: e.p, l: e.l === 1 ? 2 : 3, ord: pageOrdinal(e.p) ?? start });
    }
  }
  // Until the names are measured, a one-line name is assumed; the display lays them out again with real heights.
  const lay = layoutRibbon(marks, []);
  marks.forEach((m, i) => { m.y = lay.ys[i]; });
  return { marks, height: lay.height };
}

/** The magnifier after a choice narrows the book: the service's own strips, not the contents
 *  heading, not every printed heading, and not the next service. The full book keeps buildRibbon. */
export function ribbonFromStrips(strips: readonly { id: string; start: string | number; part?: string }[]): Ribbon {
  const marks: RibbonMark[] = strips.map(s => ({
    id: s.id, t: s.part ?? String(s.id), p: String(s.start), l: 1, y: 0, ord: pageOrdinal(s.start) ?? 0,
  }));
  const lay = layoutRibbon(marks, []);
  marks.forEach((m, i) => { m.y = lay.ys[i]; });
  return { marks, height: lay.height };
}

/** Each heading's place along the book in page ordinals, continuous and never going back. Several
 *  headings printed on one page (a division, its first section and that section's opening heading
 *  all share a page; the Psalter prints several psalms a page) are spread evenly across that page
 *  instead of sharing one point. With a shared point the band sat still and then leapt past all of
 *  them at once as the page turned: the skip. Built once per list. */
const stopsCache = new WeakMap<readonly { ord: number }[], Float64Array>();
export function ribbonStops(marks: readonly { ord: number }[]): Float64Array {
  const hit = stopsCache.get(marks);
  if (hit && hit.length === marks.length) return hit;
  const n = marks.length, out = new Float64Array(n);
  let i = 0, prev = -Infinity;
  while (i < n) {
    const base = Math.max(prev, marks[i].ord);
    let j = i + 1;
    while (j < n && Math.max(base, marks[j].ord) === base) j++;
    const next = j < n ? Math.max(base, marks[j].ord) : base + 1;
    const span = Math.min(1, next - base);
    for (let m = i; m < j; m++) out[m] = base + span * (m - i) / (j - i);
    prev = base; i = j;
  }
  stopsCache.set(marks, out);
  return out;
}

/** The last heading at or before `ordinal` along the stops (binary search), or -1 before the first. */
function stopAt(stops: Float64Array, ordinal: number): number {
  let lo = 0, hi = stops.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (stops[mid] <= ordinal) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}

/** Where the reading ordinal sits among the headings, sliding between them continuously (see
 *  ribbonStops), so the band moves however slowly the reader does and never jumps a heading. At the
 *  first heading and the last, it rests on that heading. */
export function ribbonFocus(marks: readonly { y: number; ord: number }[], ordinal: number): number {
  if (!marks.length) return 0;
  const stops = ribbonStops(marks);
  const n = marks.length;
  if (!(ordinal > stops[0])) return marks[0].y;
  if (ordinal >= stops[n - 1]) return marks[n - 1].y;
  const i = stopAt(stops, ordinal);
  const a = marks[i], b = marks[i + 1];
  const t = (ordinal - stops[i]) / (stops[i + 1] - stops[i]);
  return a.y + (b.y - a.y) * t;
}

/** The inverse of ribbonFocus, for a finger holding the list: the ordinal that puts list offset `y`
 *  at the dot. `from` and `fromOrd` are where the list and the reader stood when it was taken, so a
 *  finger that has not moved, or pushes past either end, never moves the book backwards from there. */
export function ribbonOrdinal(marks: readonly { y: number; ord: number }[], y: number, from: number, fromOrd: number): number {
  const n = marks.length;
  if (!n || y === from) return fromOrd;
  const stops = ribbonStops(marks);
  if (y <= marks[0].y) return Math.min(fromOrd, stops[0]);
  if (y >= marks[n - 1].y) return Math.max(fromOrd, stops[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (marks[mid].y <= y) lo = mid; else hi = mid;
  }
  const span = marks[hi].y - marks[lo].y;
  return stops[lo] + (span > 0 ? (y - marks[lo].y) / span : 0) * (stops[hi] - stops[lo]);
}

/** The heading the reader is under: the last one whose stop is at or before `ordinal` (the dot's own
 *  heading, on the same continuous stops the band slides along). */
export function ribbonHere(marks: readonly { ord: number }[], ordinal: number): number {
  return Math.max(0, stopAt(ribbonStops(marks), ordinal));
}
