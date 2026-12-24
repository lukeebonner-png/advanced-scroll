/** Advanced scroll on a long table of contents.
 *
 *  A contents list gets the advanced scroll bar and magnifier only when it is longer than
 *  TOC_ADVANCED_SCROLL_MIN_VIEWPORTS screen lengths of the list itself (strictly longer: exactly
 *  that many stays plain). Luke, 2026-12-24: "if it's longer than 10 screen lengths on your phone,
 *  then it needs an advanced [scroll]". The screen length is the list's own visible height
 *  (clientHeight), measured live, so the rule adapts to any phone or desktop and to text size.
 *  Shorter lists keep the plain contents drawer with no extra chrome. */
import type { BookOutline, ScrubSection } from '../advanced-scroll';
import type { SubsectionEntry } from '../engine/schema';

export const TOC_ADVANCED_SCROLL_MIN_VIEWPORTS = 10;

/** True when a contents list `scrollHeight` px tall is longer than the minimum number of screens of `viewportHeight` px. */
export function tocNeedsAdvancedScroll(scrollHeight: number, viewportHeight: number, min = TOC_ADVANCED_SCROLL_MIN_VIEWPORTS): boolean {
  return viewportHeight > 0 && scrollHeight > viewportHeight * min;
}

/** The headings the contents drawer lists: levels 0–2 when there are at least three of them, else every entry. */
export function tocHeadings(entries: readonly SubsectionEntry[]): SubsectionEntry[] {
  const h = entries.filter(e => e.level <= 2);
  return h.length >= 3 ? h : [...entries];
}

export interface TocRow { entry: SubsectionEntry; /** virtual page of this row in the contents, from 1 */ page: number }

export interface TocGroup {
  id: string;
  label: string;
  /** the division above this group, for the edge map (a chapter, a testament, a volume) */
  part: string | null;
  rows: TocRow[];
}

export interface TocScrollModel {
  groups: TocGroup[];
  rows: TocRow[];
  scrub: (ScrubSection & { group: string | null; part?: string })[];
  titles: Record<string, string>;
  outline: BookOutline;
  /** true when the list had no hierarchy to group by and was cut into even runs */
  flat: boolean;
  /** virtual page -> the document's printed page label */
  pageLabels: string[];
}

/** Rows per run when a flat list is cut into groups for the magnifier. */
export const TOC_FLAT_RUN = 10;

const DIVISION = /^(chapter|subchapter|part|subpart|subtitle|title|volume|book)\b/i;

/** The level whose headings divide the list into groups: the coarsest level that appears at least twice. */
function groupLevel(list: readonly SubsectionEntry[]): number | null {
  // A legal contents (it lists sections, level 2) groups by its chapters, parts and subparts (level 1).
  // Otherwise the coarsest level that appears at least twice: a Bible groups by its books (level 0).
  if (list.some(e => e.level === 2) && list.filter(e => e.level === 1).length >= 2) return 1;
  for (const l of [0, 1, 2]) if (list.filter(e => e.level === l).length >= 2) return l;
  return null;
}

/** Group the listed headings for the magnifier and the edge map.
 *  Grouped: a new group starts at each heading of the dividing level (and at each coarser one).
 *  Flat (no hierarchy, as in the Federalist Papers): even runs of TOC_FLAT_RUN rows, named by their first row. */
export function groupToc(list: readonly SubsectionEntry[]): { groups: TocGroup[]; flat: boolean } {
  const rows: TocRow[] = list.map((entry, i) => ({ entry, page: i + 1 }));
  const gl = groupLevel(list);
  const groups: TocGroup[] = [];
  if (gl == null || list.every(e => e.level === gl)) {
    for (let i = 0; i < rows.length; i += TOC_FLAT_RUN) {
      const run = rows.slice(i, i + TOC_FLAT_RUN);
      groups.push({ id: `t${groups.length}`, label: run[0].entry.label, part: null, rows: run });
    }
    return { groups, flat: true };
  }
  // The edge map's parts: the coarsest headings (level 0) when there are several, else the chapters.
  const byLevel0 = gl === 1 && list.filter(e => e.level === 0).length >= 2;
  const chapterish = (e: SubsectionEntry) => e.level <= 1 && /^chapter\b/i.test(e.label);
  const byChapter = gl === 1 && !byLevel0 && list.filter(chapterish).length >= 2;
  let division: string | null = null;
  for (const r of rows) {
    const e = r.entry;
    const last = groups[groups.length - 1];
    if (byLevel0 ? e.level === 0 : byChapter ? chapterish(e) : e.level < gl) division = e.label;
    if (!last || e.level <= gl) {
      if (e.level < gl && division == null) division = e.label;
      groups.push({ id: `t${groups.length}`, label: e.label, part: e.level < gl ? e.label : division, rows: [r] });
    } else last.rows.push(r);
  }
  // A coarser heading followed at once by a dividing heading would leave a one-row group; fold it forward.
  const merged: TocGroup[] = [];
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i], next = groups[i + 1];
    if (next && g.rows.length === 1 && g.rows[0].entry.level < gl && next.rows[0].entry.level === gl) {
      next.rows = [...g.rows, ...next.rows];
      continue;
    }
    merged.push(g);
  }
  merged.forEach((g, i) => { g.id = `t${i}`; });
  return { groups: merged, flat: false };
}

/** Everything PageDisplay reads for a contents list, plus the rows to draw. */
export function buildTocScroll(list: readonly SubsectionEntry[]): TocScrollModel {
  const { groups, flat } = groupToc(list);
  const scrub: TocScrollModel['scrub'] = [];
  const titles: Record<string, string> = {};
  const outline: BookOutline = {};
  const pageLabels: string[] = [];
  const rows: TocRow[] = [];
  for (const g of groups) {
    const first = g.rows[0].page, last = g.rows[g.rows.length - 1].page;
    scrub.push({ id: g.id, start: first, end: last, group: g.part ?? g.label, part: g.part ?? undefined });
    titles[g.id] = g.label.toLowerCase();
    for (const r of g.rows) {
      rows.push(r);
      pageLabels[r.page] = r.entry.pageLabel;
      if (r.entry.label.toLowerCase() === titles[g.id]) continue;
      const structural = r.entry.level <= 1 || DIVISION.test(r.entry.label);
      (outline[g.id] ??= []).push({ p: String(r.page), t: r.entry.label.toLowerCase(), l: structural && !flat ? 1 : 2 });
    }
  }
  return { groups, rows, scrub, titles, outline, flat, pageLabels };
}
