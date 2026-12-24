/** The map beside the scroll bar: the document's top divisions set down its height, their names
 *  kept clear of each other and of the finger on the bar. Pure layout. */

export const FRONT_MATTER = 'Front matter';

export interface RailPart { key: string; name: string; /** 0..1 down the bar */ top: number; height: number }

/** One band per top division (a run of sections sharing a group). */
export function buildRail(sections: readonly { group?: string; scrollRatio: number }[]): RailPart[] {
  const parts: RailPart[] = [];
  for (const s of sections) {
    const key = s.group ?? '';
    const last = parts[parts.length - 1];
    if (last && last.key === key) continue;
    if (last) last.height = s.scrollRatio - last.top;
    parts.push({ key, name: key || FRONT_MATTER, top: s.scrollRatio, height: 0 });
  }
  const last = parts[parts.length - 1];
  if (last) last.height = 1 - last.top;
  return parts;
}

/** The band a place falls in, or -1. */
export function partAt(parts: readonly RailPart[], fraction: number): number {
  let at = -1;
  for (let i = 0; i < parts.length && parts[i].top <= fraction + 1e-9; i++) at = i;
  return at;
}

/** Which names fit on a bar `span` px tall at about `each` px apiece: the largest divisions first,
 *  in document order. */
export function fitParts(parts: readonly RailPart[], span: number, each = 30): number[] {
  const room = Math.max(1, Math.floor(span / each));
  return parts.map((p, i) => i).sort((a, b) => parts[b].height - parts[a].height).slice(0, room).sort((a, b) => a - b);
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
