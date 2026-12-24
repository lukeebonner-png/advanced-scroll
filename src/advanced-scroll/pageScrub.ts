/** The Whole Book's grabbable scroll bar: a thumb's position along the bar and a printed page.
 *  Pages are numbered by where they fall in the book (i–x, then 1–804), so the bar spans every
 *  page evenly whichever sections are loaded. Pure helpers; the dragging lives in PageDisplay. */

export interface ScrubSection { id: string; start: number | string; end: number | string }
export interface ScrubSpan { id: string; first: number; count: number; from: number }
export interface Scrub { spans: ScrubSpan[]; total: number }
export interface ScrubTarget { id: string; page: string }

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10 };
const ROMAN_PAGES = 10; // the front matter runs i–x, then page 1 follows

/** A printed page label's place in the book, counting from 1 (i = 1, x = 10, 1 = 11); null if unreadable. */
export function pageOrdinal(label: string | number): number | null {
  const s = String(label).trim().toLowerCase();
  if (/^\d+$/.test(s)) return ROMAN_PAGES + Number(s);
  if (!/^[ivx]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]], next = ROMAN[s[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  return total >= 1 && total <= ROMAN_PAGES ? total : null;
}

const ROMAN_LABELS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
/** The printed label of the page at that place in the book (inverse of pageOrdinal). */
export function pageLabel(ordinal: number): string {
  const n = Math.max(1, Math.round(ordinal));
  return n <= ROMAN_PAGES ? ROMAN_LABELS[n - 1] : String(n - ROMAN_PAGES);
}

/** The pages each visible section covers, one after another along the bar. */
export function buildScrub(sections: ScrubSection[]): Scrub {
  const spans: ScrubSpan[] = [];
  let from = 0;
  for (const s of sections) {
    const a = pageOrdinal(s.start), b = pageOrdinal(s.end);
    if (a == null || b == null) continue;
    const count = Math.max(1, b - a + 1);
    spans.push({ id: s.id, first: a, count, from });
    from += count;
  }
  return { spans, total: from };
}

/** The page under a thumb `f` of the way down the bar (0 top, 1 bottom). */
export function targetAt(scrub: Scrub, f: number): ScrubTarget | null {
  const { spans, total } = scrub;
  if (!total) return null;
  const k = Math.round(Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0)) * (total - 1));
  let lo = 0, hi = spans.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (spans[mid].from <= k) lo = mid; else hi = mid - 1;
  }
  const s = spans[lo];
  return { id: s.id, page: pageLabel(s.first + (k - s.from)) };
}

/** Each bar's spans by section id, built once per bar. A drag maps every loaded page rule to the bar
 *  on each frame, which used to scan every span for every rule. */
const spanIndex = new WeakMap<Scrub, Map<string, ScrubSpan[]>>();
function spansOf(scrub: Scrub, id: string | null): ScrubSpan[] {
  if (id == null) return [];
  let m = spanIndex.get(scrub);
  if (!m) {
    m = new Map();
    for (const s of scrub.spans) {
      const list = m.get(s.id);
      if (list) list.push(s);
      else m.set(s.id, [s]);
    }
    spanIndex.set(scrub, m);
  }
  return m.get(id) ?? [];
}
/** The span for a section. One span (the whole book, or a section that was not split) is that span.
 *  Several strips of one service share an id: the strip that contains `ordinal`, or the first when
 *  the page is unknown. */
function spanOf(scrub: Scrub, id: string | null, ordinal?: number | null): ScrubSpan | undefined {
  const all = spansOf(scrub, id);
  if (all.length <= 1 || ordinal == null) return all[0];
  for (const s of all) if (ordinal >= s.first && ordinal < s.first + s.count) return s;
  let best = all[0];
  for (const s of all) if (s.first <= ordinal) best = s;
  return best;
}

/** How far down the bar a page sits (inverse of targetAt); a page outside the bar sits at its nearer end. */
export function fractionOf(scrub: Scrub, id: string | null, page: string | null): number {
  const { total } = scrub;
  if (total <= 1) return 0;
  const o = page == null ? null : pageOrdinal(page);
  const s = spanOf(scrub, id, o);
  if (!s) return 0;
  const off = o == null ? 0 : Math.min(s.count - 1, Math.max(0, o - s.first));
  return (s.from + off) / (total - 1);
}

/** The printed page ordinal under a thumb `f` of the way down the bar, sliding between pages
 *  instead of snapping to the nearest one. Inverse of the fraction a page occupies. */
export function ordinalAtFraction(scrub: Scrub, f: number): number {
  const { spans, total } = scrub;
  if (!spans.length) return 1;
  if (total <= 1) return spans[0].first;
  const k = Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0)) * (total - 1);
  let lo = 0, hi = spans.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (spans[mid].from <= k) lo = mid; else hi = mid - 1;
  }
  const s = spans[lo];
  return s.first + Math.min(s.count - 1e-4, Math.max(0, k - s.from));
}

/** A place on the page the bar can be measured against: a printed page rule, the top of a section
 *  (`start`), or the foot of a section that has fully painted (`end`); the last two have no `page`. */
export interface BarMark { id: string; page: string; top: number; start?: boolean; end?: boolean }

/** How far down the bar a mark sits. A section's top is its first page, and its foot is where the next
 *  one's first page begins (the bar's last place, for the last section). Those two measure the pages a
 *  section prints without a rule: the first pages of one that opens on a title, the last of one that
 *  ends on a table. */
export function markFraction(scrub: Scrub, m: BarMark): number {
  if (!m.start && !m.end) return fractionOf(scrub, m.id, m.page);
  const { total } = scrub;
  const all = spansOf(scrub, m.id);
  const s = m.end ? all[all.length - 1] : all[0];
  if (!s || total <= 1) return 0;
  return Math.min(1, (m.start ? s.from : s.from + s.count) / (total - 1));
}

interface Pt { top: number; f: number }
const pointCache = new WeakMap<readonly BarMark[], { scrub: Scrub; pts: Pt[] }>();

/** The marks as points (offset, fraction of the bar), cached per list so a drag does not rebuild them
 *  every frame, and made consistent: the longest run whose fractions never go back as the offsets go
 *  down the page. A rule whose page number disagrees with its neighbours (a repeated page, text brought
 *  in from elsewhere) is left out, instead of making the search stop at it for every thumb position. */
export function barPoints(scrub: Scrub, marks: readonly BarMark[]): readonly Pt[] {
  const hit = pointCache.get(marks);
  if (hit && hit.scrub === scrub) return hit.pts;
  const all: Pt[] = marks.map(m => ({ top: m.top, f: markFraction(scrub, m) }));
  // Longest non-decreasing run by fraction (patience sorting, O(n log n)); ties keep both marks.
  const tails: number[] = [], prev: number[] = new Array(all.length).fill(-1);
  for (let i = 0; i < all.length; i++) {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (all[tails[mid]].f <= all[i].f) lo = mid + 1; else hi = mid; }
    prev[i] = lo > 0 ? tails[lo - 1] : -1;
    tails[lo] = i;
  }
  const keep: Pt[] = [];
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) keep.push(all[k]);
  keep.reverse();
  pointCache.set(marks, { scrub, pts: keep });
  return keep;
}

/** Whether the page under `f` is among the page rules already on screen. */
export function fractionCovered(scrub: Scrub, marks: readonly { id: string; start?: boolean }[], f: number): boolean {
  const t = targetAt(scrub, f);
  // A section's top says only that it is on the page, not that any of its text is.
  return !!t && marks.some(m => m.id === t.id && !m.start);
}

/** The scroll offset that puts the reading line on the place `f` of the way down the bar,
 *  sliding between the marks on either side. Null when those marks are not loaded.
 *  `line` is how far below the scroll origin the reading line sits (see readingLine). */
export function scrollTopAtFraction(scrub: Scrub, marks: readonly BarMark[], f: number, line = 0): number | null {
  if (!marks.length || scrub.total <= 1 || !fractionCovered(scrub, marks, f)) return null;
  return interpolate(barPoints(scrub, marks), f, line);
}
function interpolate(pts: readonly Pt[], f: number, line: number): number {
  const x = Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0));
  if (x <= pts[0].f) return Math.max(0, pts[0].top - line);
  // The last point at or before x, then the next: binary search, as the points are in order.
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid].f < x) lo = mid; else hi = mid - 1; }
  const a = pts[lo], b = pts[lo + 1];
  if (!b || b.f <= a.f) return Math.max(0, a.top - line);
  const t = (x - a.f) / (b.f - a.f);
  return Math.max(0, a.top + (b.top - a.top) * t - line);
}

/** How far the scroll may run past the last painted page rule while more of the book is still
 *  arriving, so the book keeps moving with the thumb instead of stopping and then leaping. */
export const SCROLL_LEAD = 1400;
/** Used for the slope past the painted pages when too little is painted to measure one: a page's height. */
const FALLBACK_PAGE_PX = 900;

/** The px per bar fraction past an edge of the painted marks, measured over the nearest marks that
 *  differ in fraction (two marks on the same printed page say nothing about it) and up to a few pages in,
 *  so a single short or crowded page does not set the pace for the whole lead. */
function edgeSlope(scrub: Scrub, pts: readonly Pt[], above: boolean): number {
  const n = pts.length;
  const edge = above ? pts[0] : pts[n - 1];
  let other: Pt | null = null;
  for (let k = 1; k < n && k <= 12; k++) {
    const p = above ? pts[k] : pts[n - 1 - k];
    if (Math.abs(p.f - edge.f) > 1e-9) { other = p; if (Math.abs(p.f - edge.f) * (scrub.total - 1) >= 3) break; }
  }
  if (!other) return FALLBACK_PAGE_PX * Math.max(1, scrub.total - 1);
  return Math.max(0, (edge.top - other.top) / (edge.f - other.f));
}

/** Where a held (or just released) thumb wants the book. Between painted marks this is the place between
 *  them (`exact` once the page itself is painted). Past the last painted mark, or above the first (the
 *  rest of that section, or the next one, has not painted yet) it keeps the same slope for at most
 *  `SCROLL_LEAD` px, so the book never stops at the edge of what is painted and never leaps when the
 *  rest arrives. Null only when nothing is painted. */
export function scrollTopAim(scrub: Scrub, marks: readonly BarMark[], f: number, line = 0): { top: number; exact: boolean } | null {
  if (!marks.length || scrub.total <= 1) return null;
  const pts = barPoints(scrub, marks);
  if (!pts.length) return null;
  const x = Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0));
  const first = pts[0], last = pts[pts.length - 1];
  if (x >= first.f && x <= last.f) return { top: interpolate(pts, x, line), exact: fractionCovered(scrub, marks, x) };
  const above = x < first.f;
  const edge = above ? first : last;
  const lead = Math.min(SCROLL_LEAD, edgeSlope(scrub, pts, above) * Math.abs(x - edge.f));
  return { top: Math.max(0, edge.top + (above ? -lead : lead) - line), exact: false };
}

/** How far down the bar a reading line sits, sliding between the marks on either side of it
 *  instead of stepping only when the page number changes. `marks` are in content order by `top`. */
export function fractionAtLine(scrub: Scrub, marks: readonly BarMark[], line: number): number | null {
  if (!marks.length || scrub.total <= 1) return null;
  const pts = barPoints(scrub, marks);
  if (!pts.length) return null;
  let lo = 0, hi = pts.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].top <= line) { at = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  const prev = pts[Math.max(0, at)];
  const next = at >= 0 && at + 1 < pts.length ? pts[at + 1] : null;
  if (!next || next.top <= prev.top) return prev.f;
  const t = Math.min(1, Math.max(0, (line - prev.top) / (next.top - prev.top)));
  return prev.f + (next.f - prev.f) * t;
}

/** Where the thumb's top edge sits, in px down a track, for a fraction of the bar. */
export function thumbOffset(f: number, trackPx: number, thumbPx: number): number {
  return Math.min(1, Math.max(0, f)) * Math.max(0, trackPx - thumbPx);
}

/** The fraction a thumb whose top edge is `offsetPx` down a track stands for (inverse of thumbOffset). */
export function fractionAtOffset(offsetPx: number, trackPx: number, thumbPx: number): number {
  const room = trackPx - thumbPx;
  return room > 0 ? Math.min(1, Math.max(0, offsetPx / room)) : 0;
}

/** The thumb's top, in px down the track, that keeps the pointer on the point `grab` px below that
 *  top. `pointerY` and `trackTop` are both viewport CSS pixels. When the track itself shifts (the
 *  title bar, the browser chrome) a stationary pointer needs a new top, or the thumb walks off by
 *  exactly that shift and stays there for the rest of the drag. */
export function thumbTopForPointer(pointerY: number, trackTop: number, grab: number, trackPx: number, thumbPx: number): number {
  return thumbOffset(fractionAtOffset(pointerY - trackTop - grab, trackPx, thumbPx), trackPx, thumbPx);
}

/** Where a place sits along the bar, in bar pages (0 at the top, total - 1 at the foot): continuous
 *  and never going back, even where one section begins on the page the last one ends (a printed page
 *  counted in both) or the numbering turns from roman to arabic. The magnifier slides along this,
 *  not along printed page numbers, so a section boundary cannot pull it back a page. */
export function barAtFraction(scrub: Scrub, f: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0)) * Math.max(0, scrub.total - 1);
}

/** A printed page ordinal within a section, in bar pages (see barAtFraction); null if the section is off the bar. */
export function barAtOrdinal(scrub: Scrub, id: string, ordinal: number): number | null {
  const s = spanOf(scrub, id, ordinal);
  if (!s) return null;
  return s.from + Math.min(s.count - 1e-4, Math.max(0, ordinal - s.first));
}
