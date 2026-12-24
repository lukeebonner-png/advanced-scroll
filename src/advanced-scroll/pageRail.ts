/** The Whole Book's scroll bar as a map of the contents: the parts (the contents' headings) and
 *  the sections inside them, placed to scale along the bar by page. The handle's centre sits on
 *  its page, so a page `k` of `total` sits k/(total-1) of the way down the rail, and a part's band
 *  runs from half a page before its first page to half a page after its last. Pure helpers; the
 *  drawing lives in PageDisplay. */
import { buildScrub, pageOrdinal, type ScrubSection } from './pageScrub';
import { titleCase } from './titleCase';

/** The label for the opening pages, which the printed contents sets under no heading. */
export const FRONT_MATTER = 'Front matter';

export interface RailPart {
  key: string; name: string;
  /** Printed labels of the part's first and last pages. */
  first: string; last: string;
  /** Percent down the rail where the band starts, and its height in percent. */
  top: number; height: number;
  sections: string[];
}
export interface RailTick { id: string; top: number; part: boolean }
export interface Rail { parts: RailPart[]; ticks: RailTick[]; partOf: Record<string, number>;
  /** Each section's own stretch of the rail, in percent. */
  spans: Record<string, { top: number; height: number }> }

export function buildRail(sections: (ScrubSection & { group?: string | null; part?: string })[]): Rail {
  const scrub = buildScrub(sections);
  const total = scrub.total;
  const pct = (k: number) => total > 1 ? Math.min(100, Math.max(0, (k / (total - 1)) * 100)) : (k <= 0 ? 0 : 100);
  const parts: RailPart[] = [];
  const ticks: RailTick[] = [];
  const partOf: Record<string, number> = {};
  const spans: Rail['spans'] = {};
  // Walk the sections in the same order buildScrub does. A map keyed only by id would keep the
  // last strip of a narrowed service, and every strip of that service would collapse into one band.
  let si = 0;
  for (const s of sections) {
    const a = pageOrdinal(s.start), b = pageOrdinal(s.end);
    if (a == null || b == null) continue;
    const sp = scrub.spans[si++];
    if (!sp) continue;
    const key = s.part ?? s.group ?? '';
    const last = parts[parts.length - 1];
    const top = pct(sp.from - 0.5), bottom = pct(sp.from + sp.count - 0.5);
    if (last && last.key === key) {
      last.height = bottom - last.top; last.last = String(s.end); last.sections.push(s.id);
      ticks.push({ id: s.id, top, part: false });
    } else {
      parts.push({ key, name: s.part ? titleCase(s.part) : s.group ? titleCase(s.group) : FRONT_MATTER, first: String(s.start), last: String(s.end), top, height: bottom - top, sections: [s.id] });
      ticks.push({ id: s.id, top, part: true });
    }
    // The full book has one section per id, so the band is that section's contents part.
    // A narrowed service repeats an id across strips; the band for a page is partAt, not this.
    if (!s.part || partOf[s.id] == null) partOf[s.id] = parts.length - 1;
    if (!s.part) spans[s.id] = { top, height: bottom - top };
  }
  return { parts, ticks, partOf, spans };
}

/** The edge-map band for a page. The full book has one band per contents part. A narrowed service
 *  splits one section into several strips that share that section's id, so the band is the strip
 *  whose pages contain this one. */
export function partAt(rail: Rail, id: string | null, page: string | null): number {
  if (!id) return -1;
  const o = page == null ? null : pageOrdinal(page);
  if (o != null) {
    for (let i = 0; i < rail.parts.length; i++) {
      const p = rail.parts[i];
      if (!p.sections.includes(id)) continue;
      const a = pageOrdinal(p.first), b = pageOrdinal(p.last);
      if (a != null && b != null && o >= Math.min(a, b) && o <= Math.max(a, b)) return i;
    }
  }
  return rail.partOf[id] ?? -1;
}

/** How strongly a point `y` feels a circular lens centred at `at`. 1 at the centre, 0 at the rim,
 *  the profile of a circle, so a nudge fades off above and below rather than cutting a hard band. */
export function lensFalloff(y: number, at: number, radius: number): number {
  if (!(radius > 0)) return 0;
  const x = Math.abs(y - at) / radius;
  if (x >= 1) return 0;
  return Math.sqrt(1 - x * x);
}

/** How far (px) a title slides left out of the way of the reader's thumb on the bar.
 *  The thumb is a round pad centred on the finger, `radius` px up and down, reaching `reach` px
 *  left past the titles' edge at its widest (less `gap`, if the edge sits that far from the finger).
 *  The title's right edge is the vertical segment from its top-right corner (`top`) to its
 *  bottom-right corner (`bottom`), and the push is set by the point of that segment nearest the
 *  finger: full while the finger passes anywhere alongside the edge, falling away from the nearest
 *  corner. The pad's outline is a dome, 1 - smoothstep(u²), close to a circle across its middle but
 *  with no slope where it meets the edge, so a title eases into its slide and eases back to rest. */
export function thumbClearance(top: number, bottom: number, at: number, radius: number, reach: number, gap = 0): number {
  if (!(radius > 0) || !(reach > 0)) return 0;
  const dy = at < top ? top - at : at > bottom ? at - bottom : 0;
  if (dy >= radius) return 0;
  const v = (dy / radius) ** 2;
  return Math.max(0, reach * (1 - v * v * (3 - 2 * v)) - gap);
}

/** Where the part titles beside the map sit. Returns each title's top.
 *  Every title rests centred on its strip. Titles that would touch their neighbours negotiate: at
 *  rest they spread just far enough apart to clear (see spreadLabels). When the highlighted title is
 *  one of a negotiating group, or a neighbour reaches into its highlight, it takes the centre of its
 *  own strip and the titles in the way give ground above and below, only as far as they must.
 *  `band` is the highlighted part's strip: the highlight covers the strip and the title, and no other
 *  title may sit inside it. A title with room never moves, and highlighting it changes nothing. */
export function placeTitles(centres: number[], heights: number[], span: number, focus = -1, gap = 4, band?: { top: number; bottom: number }): number[] {
  const n = centres.length;
  const rest = spreadLabels(centres, heights, span, gap);
  if (focus < 0 || focus >= n) return rest;
  // A title's own centred top, kept on the rail.
  const own = (i: number) => Math.min(Math.max(0, centres[i] - heights[i] / 2), Math.max(0, span - heights[i]));
  const ft = own(focus);
  // The highlight's reach: the title on its strip's centre, and the strip itself.
  const top = band ? Math.min(band.top, ft) : ft;
  const bottom = band ? Math.max(band.bottom, ft + heights[focus]) : ft + heights[focus];
  // Neighbours negotiate when spreading left them only the minimum gap (or less) apart.
  const touching = (i: number) => rest[i + 1] - (rest[i] + heights[i]) <= gap + 0.5;
  let a = focus, b = focus;
  while (a > 0 && touching(a - 1)) a--;
  while (b < n - 1 && touching(b)) b++;
  const clearAbove = focus === 0 || rest[focus - 1] + heights[focus - 1] + gap <= top + 1e-6;
  const clearBelow = focus === n - 1 || rest[focus + 1] >= bottom + gap - 1e-6;
  if (a === b && clearAbove && clearBelow) return rest;
  const y = rest.slice();
  y[focus] = ft;
  // Give ground: the group's titles start from their own centres, titles past the group from where
  // they rest. Once one past the group is unmoved, the rest beyond it are too.
  let limit = top - gap;
  for (let i = focus - 1; i >= 0; i--) {
    const v = Math.min(i >= a ? own(i) : rest[i], limit - heights[i]);
    if (i < a && v === rest[i]) break;
    y[i] = v;
    limit = v - gap;
  }
  limit = bottom + gap;
  for (let i = focus + 1; i < n; i++) {
    const v = Math.max(i <= b ? own(i) : rest[i], limit);
    if (i > b && v === rest[i]) break;
    y[i] = v;
    limit = v + heights[i] + gap;
  }
  // Past an end of the rail, fold back toward the highlighted title. It keeps its centre unless
  // there is truly no room on that side; then it gives the least ground that keeps every title clear.
  if (y[n - 1] + heights[n - 1] > span) {
    y[n - 1] = Math.max(0, span - heights[n - 1]);
    for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - heights[i] - gap);
  }
  if (y[0] < 0) {
    y[0] = 0;
    for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] + heights[i - 1] + gap);
  }
  return y;
}

/** The opt-in highlight (PageDisplay's `fitBand`): a band held to the part's own strip that no
 *  neighbouring title shares. `strip` is the part's true stretch of the track. A strip at least as
 *  tall as the title is the band; a shorter one is broadened to the title, centred on it. Where that
 *  would leave no room below for the titles that follow, the title's bottom is pinned to the strip's
 *  bottom; where no room above for those before, its top to the strip's top. Room for the other
 *  titles comes first, so nothing leaves the track: the band gives way by only what they need.
 *  Other titles keep their resting places unless the band or each other are in the way. */
export function placeFitted(centres: number[], heights: number[], span: number, focus: number, strip: { top: number; bottom: number }, gap = 8): { tops: number[]; band: [number, number] } {
  const n = centres.length, h = heights[focus];
  const total = heights.reduce((a, b) => a + b, 0);
  // Too many titles for the usual gap: close them up before anything has to leave the track.
  const g = n > 1 ? Math.max(0, Math.min(gap, (span - total) / (n - 1))) : 0;
  let min = 0, max = span;
  for (let i = 0; i < focus; i++) min += heights[i] + g;
  for (let i = focus + 1; i < n; i++) max -= heights[i] + g;
  let top = Math.max(strip.top, min), bottom = Math.min(strip.bottom, max);
  if (bottom - top < h) {
    const centre = (strip.top + strip.bottom) / 2;
    let t = centre - h / 2;
    if (t + h > max) t = strip.bottom - h;
    else if (t < min) t = strip.top;
    top = Math.max(min, Math.min(t, max - h));
    bottom = top + h;
  }
  const rest = spreadLabels(centres, heights, span, g);
  // As in placeTitles: titles that were pushed together start again from their own centres.
  const touching = (i: number) => rest[i + 1] - (rest[i] + heights[i]) <= g + 0.5;
  let a = focus, b = focus;
  while (a > 0 && touching(a - 1)) a--;
  while (b < n - 1 && touching(b)) b++;
  const own = (i: number) => i >= a && i <= b ? Math.min(Math.max(0, centres[i] - heights[i] / 2), Math.max(0, span - heights[i])) : rest[i];
  const y = rest.slice();
  y[focus] = (top + bottom - h) / 2;
  let limit = top - g;
  for (let i = focus - 1; i >= 0; i--) {
    y[i] = Math.min(own(i), limit - heights[i]);
    limit = y[i] - g;
  }
  limit = bottom + g;
  for (let i = focus + 1; i < n; i++) {
    y[i] = Math.max(own(i), limit);
    limit = y[i] + heights[i] + g;
  }
  // Keep the far titles on the track; the room reserved above means none is pushed into the band.
  let low = 0;
  for (let i = 0; i < focus; i++) { y[i] = Math.max(y[i], low); low = y[i] + heights[i] + g; }
  let high = span;
  for (let i = n - 1; i > focus; i--) { y[i] = Math.min(y[i], high - heights[i]); high = y[i] - g; }
  return { tops: y, band: [top, bottom] };
}

/** Place labels near their wanted centres without overlapping: each label keeps at least `gap`
 *  from the next, and all stay within [0, span]. Returns each label's top. */
export function spreadLabels(want: number[], heights: number[], span: number, gap = 3): number[] {
  const n = want.length, y = want.map((c, i) => c - heights[i] / 2);
  for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] + heights[i - 1] + gap);
  if (n) y[n - 1] = Math.min(y[n - 1], span - heights[n - 1]);
  for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - heights[i] - gap);
  if (n) y[0] = Math.max(y[0], 0);
  for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] + heights[i - 1] + gap);
  return y;
}
