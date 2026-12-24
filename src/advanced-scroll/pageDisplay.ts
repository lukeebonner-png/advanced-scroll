/** The Whole Book's live page-and-section display (the faded foot of the screen while you scroll).
 *  The band itself is a fixed third of the screen (see .pd in engine.css). These helpers place the
 *  section the reading line falls in, and say how many lines the title at the top of the band needs.
 *  Pure helpers only: the DOM reading and the sliding live in PageDisplay and usePageNow. */

/** How long the display stays up once the reader is at rest, in ms. Once it is up, any scroll or
 *  hold restarts this, however slowly the reader moves. */
export const PAGE_DISPLAY_IDLE_MS = 2000;

export interface SectionMarkAt { id: string; top: number }

/** The contents entry the reader is in: the last section whose top is at or above `line`
 *  (the first section before any has been reached). `marks` are in printed order. */
export function sectionAtLine(marks: SectionMarkAt[], line: number): string | null {
  let cur: string | null = marks[0]?.id ?? null;
  for (const m of marks) {
    if (m.top <= line) cur = m.id;
    else break;
  }
  return cur;
}

/** The last mark above `line` (`inclusive`: at or above), by binary search; -1 when none is.
 *  `marks` are sorted by `top`. */
export function lastAbove(marks: readonly { top: number }[], line: number, inclusive: boolean): number {
  let lo = 0, hi = marks.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = marks[mid].top;
    if (t < line || (inclusive && t === line)) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}

/** The page and the section at the reading line, from page rules and section tops in printed order:
 *  the same answers as pageAtTop and sectionAtLine, found by binary search, so a scroll frame costs
 *  a few comparisons however much of the book is loaded. */
export function placeAtLine(pages: readonly { page: string; top: number }[], sections: readonly SectionMarkAt[], line: number): { page: string | null; section: string | null } {
  const p = pages.length ? pages[Math.max(0, lastAbove(pages, line, false))].page : null;
  const s = sections.length ? sections[Math.max(0, lastAbove(sections, line, true))].id : null;
  return { page: p, section: s };
}

/** Lines a block of text takes, from its measured height and one line's height. At least one line. */
export function lineCount(heightPx: number, linePx: number): number {
  if (!(linePx > 0) || !(heightPx > 0)) return 1;
  return Math.max(1, Math.round(heightPx / linePx));
}

/** The most lines any section name needs. The display reserves room for this many lines, whatever
 *  section is showing, so its height never changes while you scroll. */
export function maxLines(heightsPx: number[], linePx: number): number {
  let n = 1;
  for (const h of heightsPx) n = Math.max(n, lineCount(h, linePx));
  return n;
}

/** How tall the old stacked foot was, in ems of the book size: the section name (`lines` lines), a
 *  rule, and the page number, plus the padding. The live band is no longer this tall — it is a third
 *  of the screen — but the title slot still reserves `lines` at `PD.line` × `PD.section`, so a longer
 *  contents entry does not change the band's height as you move. */
export const PD = { padTop: 4.3, number: 1.7, rule: 0.7, line: 1.2, section: 1.15, padBottom: 0.7 } as const;
export function displayHeightEm(lines: number): number {
  const n = Math.max(1, Math.floor(lines));
  return PD.padTop + n * PD.line * PD.section + PD.rule + PD.number + PD.padBottom;
}
