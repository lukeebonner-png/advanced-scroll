/** How the Whole Book brings a section onto the page when the scroll bar points at it, and how a
 *  section's text is put on the page without a long frame. Everything here is arithmetic on counts and
 *  costs, so the same rules hold for any section anywhere in the book. */
import type { ScrubTarget } from './pageScrub';

/** A section this many places beyond what is loaded is always added to the end (or start) of the
 *  loaded window, so the book keeps its place and keeps moving. */
export const NEAR_SECTIONS = 2;
/** Farther than that, the window still grows toward the thumb when the sections between are light
 *  enough to put on the page on the way (a run of short sections at the back of the book): at most this
 *  many places, and at most `BRIDGE_COST` of painting in the sections between. Heavier or farther, the
 *  thumb has leapt, and the book leaps with it. */
export const BRIDGE_SECTIONS = 8;
export const BRIDGE_COST = 12000;
/** How long a held thumb's jump waits before the book replaces its window, so a thumb sweeping past
 *  sections does not replace the window once for each. It then goes where the thumb points by then. */
export const REPLACE_DWELL_MS = 120;

export type Reach = 'have' | 'load' | 'extend-down' | 'extend-up' | 'replace';

/** What to do to show section `i` when sections `lo..hi` are on the page. `costs` is each section's
 *  painting cost by place in the book (see sectionCost); without it only the near rule applies. */
export function reachPlan(i: number, lo: number, hi: number, loaded: boolean, costs?: readonly number[]): Reach {
  if (i >= lo && i <= hi) return loaded ? 'have' : 'load';
  if (i > hi) return canBridge(hi + 1, i - 1, i - hi, costs) ? 'extend-down' : 'replace';
  return canBridge(i + 1, lo - 1, lo - i, costs) ? 'extend-up' : 'replace';
}
/** Whether the sections from `a` to `b` (the ones between the window and its target) are few and light
 *  enough to add on the way. `distance` counts the target. */
export function canBridge(a: number, b: number, distance: number, costs?: readonly number[]): boolean {
  if (distance <= NEAR_SECTIONS) return true;
  if (!costs || distance > BRIDGE_SECTIONS) return false;
  let sum = 0;
  for (let k = a; k <= b; k++) {
    const c = costs[k];
    if (c == null || !Number.isFinite(c)) return false;
    sum += c;
  }
  return sum <= BRIDGE_COST;
}

/** A section this costly is painted in slices. Below it the whole section paints in one short turn,
 *  and slicing only adds frames. Reaches the Psalter, the Collects, the Occasional Prayers, the
 *  lectionaries and the Calendar's tables, Midday, Morning and Evening Prayer, both Eucharists and the
 *  other long rites. */
export const STREAM_MIN = 450;
/** The cost painted per slice: a few dozen text blocks, or about one printed table; a short frame even
 *  on a slow phone. */
export const STREAM_SLICE = 180;

/** Cut a long run of items into slices of about `budget` cost to paint a few at a time. A slice never
 *  begins right after an item that `canEnd` rejects. */
export function sliceBy<T>(items: readonly T[], budget: number, weight: (item: T) => number, canEnd: (item: T) => boolean = () => true): T[][] {
  const out: T[][] = [];
  let cur: T[] = [], w = 0;
  for (let i = 0; i < items.length; i++) {
    cur.push(items[i]);
    w += weight(items[i]);
    if (w >= budget && canEnd(items[i])) { out.push(cur); cur = []; w = 0; }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** How much to paint in one frame, in the app's cost units (about one per element put on the page). At rest, one slice (a budget of 1 is
 *  always spent by the first slice). While the scroll bar is held or settling, a few slices' worth, so what
 *  the thumb points at arrives sooner, but only while frames are keeping their pace: a frame that ran long
 *  means the phone is struggling, and the next one paints a single slice. Counting cost, not slices,
 *  keeps a slice that holds a whole printed table (500 elements) from being tripled like a slice of
 *  verses (280). */
export const DRAG_FRAME_COST = 450;
export const FRAME_OK_MS = 24;
export function frameBudget(held: boolean, lastFrameMs: number): number {
  return held && lastFrameMs <= FRAME_OK_MS ? DRAG_FRAME_COST : 1;
}
/** How many of the slices from `done` on (their costs in `costs`) fit in `budget`; always at least one. */
export function slicesWithin(costs: readonly number[], done: number, budget: number): number {
  let n = 0, spent = 0;
  while (done + n < costs.length && (n === 0 || spent + costs[done + n] <= budget)) { spent += costs[done + n]; n++; }
  return n;
}

/** A section this costly is a big fetch as well as a big paint (the Psalter is three quarters of a
 *  megabyte), so it is asked for as soon as it is within the window's reach, not when the thumb gets there. */
export const PREFETCH_HEAVY = 6000;
/** Sections asked for ahead of the window's far edge, and behind its near one, whatever they are. */
export const PREFETCH_AHEAD = 2;
export const PREFETCH_BEHIND = 1;

/** Which sections to fetch ahead of time, in the order to ask: the next few in the direction of travel
 *  (and one behind), then any heavy section within bridging reach of either edge, heaviest first. Works
 *  from costs alone, so no section is named: whatever is heavy, wherever it sits in the book. */
export function prefetchPlan(costs: readonly number[], lo: number, hi: number, have: (k: number) => boolean, reach = BRIDGE_SECTIONS): number[] {
  const out: number[] = [];
  const add = (k: number) => { if (k >= 0 && k < costs.length && !have(k) && !out.includes(k)) out.push(k); };
  for (let n = 1; n <= PREFETCH_AHEAD; n++) add(hi + n);
  for (let n = 1; n <= PREFETCH_BEHIND; n++) add(lo - n);
  const heavy: number[] = [];
  for (let n = 1; n <= reach; n++) for (const k of [hi + n, lo - n]) if (Number.isFinite(costs[k]) && costs[k] >= PREFETCH_HEAVY && !have(k)) heavy.push(k);
  heavy.sort((a, b) => costs[b] - costs[a]);
  for (const k of heavy) add(k);
  return out;
}

/** What the scroll bar can ask a jump to do. */
export interface JumpOpts {
  /** The thumb is held. A window that would be replaced waits REPLACE_DWELL_MS first. */
  held?: boolean;
  /** The book is gliding toward the thumb by itself: bring the section on, but do not scroll to it. */
  glide?: boolean;
  /** Where the thumb points now. A jump that waited goes there, not to where the thumb was when it set off. */
  latest?: () => ScrubTarget;
}
