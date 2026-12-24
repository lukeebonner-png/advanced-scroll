/** The magnifier's list: every heading and excerpt in the document, in order, each with a page.
 *  Entries are spaced by importance, not by how many pages they cover, and the list slides
 *  continuously as the reading place moves. Pure layout in px; the drawing lives in ui/Magnifier. */
import type { SubsectionEntry } from './schema';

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

/** Move the band's headings to the places the measured layout gave them (the frame loop reads them in place). */
export function setRibbonPlaces(marks: { y: number }[], ys: readonly number[]): void {
  for (let i = 0; i < marks.length; i++) marks[i].y = ys[i];
}

/** The whole document's entries as magnifier marks, in page places. */
export function buildRibbon(entries: readonly SubsectionEntry[], pageCount: number): Ribbon {
  const marks: RibbonMark[] = entries.map(e => ({ id: e.id, t: e.label, p: e.pageLabel, l: e.level, y: 0, ord: e.ratio * pageCount }));
  const lay = layoutRibbon(marks, []);
  marks.forEach((m, i) => { m.y = lay.ys[i]; });
  return { marks, height: lay.height };
}

/** The band's offset that puts `focus` at the centre of a window `view` tall. Not clamped: the
 *  reading line stays centred at the first and last headings too. */
export function loupeCentre(focus: number, view: number): number {
  return focus - Math.max(0, view) / 2;
}

/** The entries whose boxes reach into [from, to], so only those are drawn. `tops` ascend. */
export function visibleRange(tops: readonly number[], from: number, to: number): [number, number] {
  const first = (y: number) => {
    let lo = 0, hi = tops.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tops[mid] < y) lo = mid + 1; else hi = mid; }
    return lo;
  };
  return [Math.max(0, first(from) - 1), first(to)];
}

/** Each heading's place along the document in page ordinals, continuous and never going back. Several
 *  headings printed on one page (a division, its first section and that section's opening heading
 *  all share a page; dense reference pages carry several) are spread evenly across that page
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
 *  finger that has not moved, or pushes past either end, never moves the document backwards from there. */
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
