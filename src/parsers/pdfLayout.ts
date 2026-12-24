/** The whole document read at once, by rule: which lines are running heads, which lines belong to one
 *  paragraph, which are headings, and what the book's own parts are (its bookmarks, else its printed
 *  contents, else its type sizes). Pure and deterministic. */
import { titleCase } from '../advanced-scroll/titleCase';
import type { RawDocument, RawSection } from '../engine/assemble';
import type { Block, Level } from '../engine/schema';
import { headingLevel } from '../engine/text';
import { lineText, type Line, type Span } from './pdfText';

export interface PdfPage { lines: Line[]; width: number; height: number }
export interface PdfMark { page: number; label: string; level: Level; group?: string }

const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const quantile = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
/** what two spellings of one heading share */
const key = (s: string) => s.toLowerCase().replace(/^\s*(\d+(\.\d+)*\.?\s+)?(the\s+)?/, '').replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '');
const asTitle = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  // a name opening in lower case is set in small capitals; one in full capitals is spelled out
  if (t === t.toUpperCase()) return titleCase(t.toLowerCase());
  return /^\p{Ll}/u.test(t) ? titleCase(t) : t;
};

function bodySize(pages: readonly PdfPage[]): number {
  const weight = new Map<number, number>();
  for (const p of pages) for (const l of p.lines) {
    const k = Math.round(l.size * 2) / 2;
    weight.set(k, (weight.get(k) ?? 0) + lineText(l).length);
  }
  let best = 10, most = 0;
  for (const [k, n] of weight) if (n > most) { best = k; most = n; }
  return best;
}

/* ---- running heads and folios ---------------------------------------------- */

const edgeTokens = (text: string) => {
  const t = text.split(/\s+/);
  return [t[0], t[t.length - 1]].filter(w => /^(\d{1,4}|[ivxlc]+)$/i.test(w));
};

/** The lines of each page with running heads, feet and page numbers set aside (`running`, by page), so
 *  that they shape no paragraph or heading; layoutPdf prints them back where they stood. A line goes only from
 *  the head or foot of a page, standing apart from the text, when the file marks it as furniture, or it
 *  carries the page's own number, or the same words stand there on other pages. */
export function stripRunning(pages: readonly PdfPage[], labels: readonly string[] | null, body: number): { pages: PdfPage[]; running: Line[][]; offset: number | null } {
  // one printed row may arrive as several pieces (its number drawn apart from its words)
  interface Row { y: number; size: number; tracked: boolean; artifact: boolean; lines: Line[]; text: string }
  interface Edge { page: number; row: Row; key: string; exact: string; apart: boolean; outermost: boolean }
  const edges: Edge[] = [];
  const offsets = new Map<number, number>();
  pages.forEach((p, i) => {
    const rows: Row[] = [];
    for (const l of [...p.lines].sort((a, b) => b.y - a.y || a.x0 - b.x0)) {
      const last = rows[rows.length - 1];
      if (last && last.y - l.y < 3) { last.lines.push(l); last.size = Math.max(last.size, l.size); last.artifact &&= l.artifact; }
      else rows.push({ y: l.y, size: l.size, tracked: l.tracked, artifact: l.artifact, lines: [l], text: '' });
    }
    for (const r of rows) r.text = r.lines.sort((a, b) => a.x0 - b.x0).map(lineText).join(' ');
    for (const top of [true, false]) {
      const ordered = top ? rows : [...rows].reverse();
      for (let k = 0; k < Math.min(2, ordered.length); k++) {
        const r = ordered[k];
        if (top ? r.y < p.height * 0.87 : r.y > p.height * 0.13) break;
        const next = ordered[k + 1];
        const apart = !next || Math.abs(r.y - next.y) > Math.max(body, r.size) * 1.45 || Math.abs(r.size - body) > 0.9 || r.tracked !== next.tracked;
        const side = top ? 't:' : 'b:';
        edges.push({ page: i, row: r, key: side + key(r.text).replace(/\d+/g, '#'), exact: side + key(r.text), apart, outermost: k === 0 });
        for (const t of edgeTokens(r.text)) if (/^\d+$/.test(t)) offsets.set(i - Number(t), (offsets.get(i - Number(t)) ?? 0) + 1);
      }
    }
  });
  let offset: number | null = null, seen = 2;
  for (const [k, n] of offsets) if (n > seen) { offset = k; seen = n; }
  const count = new Map<string, number>();
  for (const e of edges) for (const k of new Set([e.key, e.exact])) count.set(k, (count.get(k) ?? 0) + 1);
  const gone = new Set<Line>();
  for (const e of edges) {
    const { text, size, artifact, lines } = e.row;
    // a numbered heading in large type is not a page number
    const small = size <= body * 1.25;
    const folio = small && edgeTokens(text).some(t => t.toLowerCase() === labels?.[e.page]?.toLowerCase() || (offset !== null && Number(t) === e.page - offset));
    // further in from the edge, only words on much of the book are furniture: a note repeated
    // under a few tables or passages is part of the text
    // (there, “Chapter 2” and “Chapter 3” are different words: only the edge line may vary by number)
    const repeats = small && e.key.length > 2 && (e.outermost ? (count.get(e.key) ?? 0) >= 3 : (count.get(e.exact) ?? 0) >= Math.max(4, pages.length * 0.2));
    if ((artifact && e.outermost) || (e.apart && text.length < 140 && (folio || repeats))) for (const l of lines) gone.add(l);
  }
  return {
    pages: pages.map(p => ({ ...p, lines: p.lines.filter(l => !gone.has(l)) })),
    running: pages.map(p => p.lines.filter(l => gone.has(l)).sort((a, b) => b.y - a.y || a.x0 - b.x0)),
    offset,
  };
}

/* ---- lines into blocks ------------------------------------------------------ */

interface Metrics { body: number; width: number; leading: number; lefts: [number, number] }
interface Column { left: number; right: number }

/** A block while it is being put together. */
interface Draft {
  x: string; spans: Span[]; r?: string; rc?: boolean; num?: string;
  size: number; lines: number; first: Line; last: Line;
  align?: 'c' | 'r'; indent: number; firstIndent: boolean; tight: boolean; space: boolean;
  tracked: boolean; italic: boolean; bold: boolean; smallCaps: boolean;
}

const isBody = (l: Line, body: number) => Math.abs(l.size - body) <= 0.9;

function metrics(pages: readonly PdfPage[], body: number): Metrics {
  const widths: number[] = [], gaps: number[] = [];
  for (const p of pages) p.lines.forEach((l, i) => {
    if (!isBody(l, body)) return;
    widths.push(l.x1 - l.x0);
    const q = p.lines[i + 1];
    if (q && isBody(q, body)) { const d = (l.y - q.y) / body; if (d > 0.8 && d < 2.6) gaps.push(d); }
  });
  const width = quantile(widths, 0.9) || 1;
  const lefts: number[][] = [[], []];
  pages.forEach((p, i) => { for (const l of p.lines) if (isBody(l, body) && l.x1 - l.x0 > width * 0.7) lefts[i % 2].push(l.x0); });
  const all = [...lefts[0], ...lefts[1]];
  return { body, width, leading: quantile(gaps, 0.35) || 1.2, lefts: [median(lefts[0].length ? lefts[0] : all), median(lefts[1].length ? lefts[1] : all)] };
}

/** The text column or columns of a page: left edges that many lines share, far enough apart that the
 *  lines of one end before the next begins. */
function columns(p: PdfPage, i: number, m: Metrics): (l: Line) => Column {
  const lines = p.lines.filter(l => isBody(l, m.body));
  const usual = m.lefts[i % 2] || (p.width - m.width) / 2;

  const clusters: Line[][] = [];
  for (const l of [...lines].sort((a, b) => a.x0 - b.x0)) {
    const last = clusters[clusters.length - 1];
    if (last && l.x0 - last[0].x0 < m.body * 3) last.push(l); else clusters.push([l]);
  }
  const cols: Column[] = [];
  for (const set of clusters) {
    if (set.length < 8 || set.length < lines.length * 0.15) continue;
    const left = quantile(set.map(l => l.x0), 0.05), right = quantile(set.map(l => l.x1), 0.95);
    const before = cols[cols.length - 1];
    if (right - left > p.width * 0.18 && (!before || left > before.right - m.body)) cols.push({ left, right });
  }
  if (cols.length > 1) {
    return l => {
      let at = cols[0];
      for (const c of cols) if (l.x0 > c.left - m.body) at = c;
      // a line running across the gutter belongs to the page, not to a column
      return l.x1 > at.right + m.body * 2 ? { left: cols[0].left, right: cols[cols.length - 1].right } : at;
    };
  }

  const long = lines.filter(l => l.x1 - l.x0 > m.width * 0.7);
  const left = long.length > 1 ? quantile(long.map(l => l.x0), 0.05) : usual;
  const only = { left, right: Math.max(left + m.width, ...long.map(l => l.x1)) };
  return () => only;
}

/** share of the line's letters carrying a style */
const styled = (l: Line, bit: number) => {
  let on = 0, all = 0;
  for (const s of l.segs) {
    all += s.text.replace(/\s/g, '').length;
    for (const [a, b, st] of s.spans) if (st & bit) on += s.text.slice(a, b).replace(/\s/g, '').length;
  }
  return all > 0 && on >= all * 0.9;
};

function draft(l: Line, col: Column, body: number, width: number): Draft {
  const em = l.size;
  let x = '', r: string | undefined, rc = false;
  const spans: Span[] = [];
  let segs = l.segs;
  if (segs.length > 1 && segs[segs.length - 1].x1 > col.right - em * 1.5) {
    const last = segs[segs.length - 1];
    r = last.text;
    rc = last.spans.reduce((n, [a, b, s]) => n + (s & 4 ? b - a : 0), 0) > (r.match(/\p{L}/gu)?.length ?? 0) * 0.7;
    segs = segs.slice(0, -1);
  }
  for (const s of segs) {
    if (x) x += '\u2003';
    for (const [a, b, st] of s.spans) spans.push([x.length + a, x.length + b, st]);
    x += s.text;
  }
  const mid = (l.x0 + l.x1) / 2, centre = (col.left + col.right) / 2;
  const inset = l.x0 - col.left;
  // a display line (letter-spaced or large) may nearly fill the measure and still be centred
  const clear = l.tracked || em >= body * 1.22 ? em * 0.35 : em * 1.2;
  const centred = l.segs.length === 1 && inset > clear && col.right - l.x1 > clear 
    && (Math.abs(mid - centre) < Math.max(5, (col.right - col.left) * 0.035) || (Math.abs(mid - width / 2) < width * 0.012 && inset > em * 3));
  const flushRight = !centred && l.segs.length === 1 && inset > (col.right - col.left) * 0.4 && l.x1 > col.right - em;
  const letters = x.replace(/[^\p{L}]/gu, '');
  return {
    x, spans, r, rc, num: l.num, size: l.size, lines: 1, first: l, last: l,
    align: centred ? 'c' : flushRight ? 'r' : undefined,
    // text set far across the measure is a box or a column of its own, not an indent
    indent: centred || flushRight || inset < em * 0.6 || inset > (col.right - col.left) * 0.3 ? 0 : Math.min(6, Math.round((inset / em / 1.1) * 2) / 2),
    firstIndent: false, tight: false, space: true,
    tracked: l.tracked, italic: styled(l, 1), bold: styled(l, 2),
    // small capitals by their drawing, or letter-spaced lower case, which is how they are set
    smallCaps: letters.length > 1 && (styled(l, 4) || (l.tracked && !/\p{Lu}/u.test(letters) && /\p{Ll}/u.test(letters))),
  };
}

function append(d: Draft, next: Draft, br: string) {
  let head = d.x;
  let glue = br;
  if (br === ' ' && /\p{L}-$/u.test(head)) {
    if (/^\p{Ll}/u.test(next.x)) head = head.slice(0, -1);
    glue = '';
  }
  const at = head.length + glue.length;
  d.x = head + glue + next.x;
  for (const [a, b, s] of next.spans) d.spans.push([at + a, Math.min(at + b, d.x.length), s]);
  d.r = next.r ?? d.r;
  d.rc ||= next.rc;
  d.lines++;
  d.last = next.first;
}

function pageDrafts(p: PdfPage, index: number, m: Metrics): Draft[] {
  const column = columns(p, index, m);
  const out: Draft[] = [];
  let cur: Draft | null = null;
  for (const l of p.lines) {
    const col = column(l);
    const next = draft(l, col, m.body, p.width);
    if (cur) {
      const prev: Line = cur.last, gap = prev.y - l.y, em = Math.max(prev.size, l.size);
      const near = gap > 0 && gap <= em * Math.max(m.leading * 1.22, 1.3);
      const alike = Math.abs(prev.size - l.size) < 0.8 && prev.tracked === l.tracked && next.italic === cur.italic && next.bold === cur.bold;
      const words = lineText(l);
      const word = ((l.x1 - l.x0) * (words.split(/\s/)[0].length + 1)) / Math.max(1, words.length);
      // The first word of this line would not have fitted on the one above, or the sentence plainly
      // runs on: typesetters who balance a paragraph break some lines early.
      const above = lineText(prev);
      const wrapped = prev.x1 + word > col.right - em * 0.3
        || (prev.x1 - col.left > (col.right - col.left) * 0.75 && /[\p{L},\-]$/u.test(above) && /^\p{Ll}/u.test(words));
      let join: string | null = null;
      // a paragraph may open with a bold or italic phrase that fills its first line
      const runIn = !alike && cur.lines === 1 && wrapped && (cur.bold || cur.italic) && !next.bold && !next.italic
        && Math.abs(prev.size - l.size) < 0.8 && next.spans[0]?.[0] === 0 && !!(next.spans[0][2] & 3) && !cur.align;
      if (near && (alike || runIn) && !l.num && !cur.r) {
        if (cur.align === 'c' || next.align === 'c') {
          // centred lines break where the page broke them
          // a long line carries its title on; short ones are a list, each its own
          if (cur.align === next.align && prev.x1 - prev.x0 + word > (col.right - col.left) * 0.8) join = '\n';
          else if (wrapped && cur.lines > 1 && !cur.align) join = ' ';
        } else if (cur.align !== 'r' && next.align !== 'r') {
          const shift = l.x0 - prev.x0;
          const moved = cur.lines > 1 ? Math.abs(shift) > em * 0.8 : shift > em * 0.8 && !cur.num && !wrapped;
          if (wrapped && !moved) {
            join = ' ';
            if (cur.lines === 1 && shift < -em * 0.6 && !cur.num) { cur.firstIndent = cur.indent > 0; cur.indent = next.indent; }
          }
        }
      }
      if (join !== null) {
        if (runIn) cur.bold = cur.italic = false;
        append(cur, next, join);
        continue;
      }
      next.tight = gap > 0 && gap <= em * m.leading * 1.12;
      next.space = !next.tight;
    }
    out.push((cur = next));
  }
  return out;
}

/* ---- headings --------------------------------------------------------------- */

/** How strongly a block reads as a heading: 2 a large one, 3 a smaller one, null not at all. */
function headingRank(d: Draft, body: number): 2 | 3 | null {
  const t = d.x.replace(/\s+/g, ' ').trim();
  const letters = t.replace(/[^\p{L}]/gu, '');
  // a small connecting word set on its own line above a title is not a heading
  if (/^(the|a|an|and|or|of|for|with|to)$/i.test(t)) return null;
  if (letters.length < 2 || t.length > 120 || d.lines > 3 || d.num || d.r || d.align === 'r') return null;
  const numbered = /^(book|part|title|volume|chapter|article|appendix|section|§|\d+(\.\d+)*[.)]?\s)/i.test(t) && headingLevel(t) !== null;
  if (/[,;:\-]$/.test(t) || /^[•·‣▪●◦*–—]/.test(t) || (/\.$/.test(t) && !numbered)) return null;
  if (d.size >= body * 1.22) return 2;
  if (d.italic || t.length > 80 || d.size < body * 0.9) return null;
  const caps = letters === letters.toUpperCase() && letters.length > 3;
  const set = d.smallCaps || caps || d.bold || d.tracked;
  if (d.align === 'c' && (set || d.size >= body * 1.03)) return 3;
  if (d.space && (d.size >= body * 1.08 || (d.lines === 1 && ((t.split(' ').length <= 10 && (d.bold || caps || d.smallCaps)) || numbered)))) return 3;
  return null;
}

/* ---- the printed contents --------------------------------------------------- */

interface TocEntry { title: string; folio: string; level: Level; group?: string }

const FOLIO = /^(\d{1,4}|[ivxlc]{1,7})$/i;
const LEADERS = /^(.*?\S)\s*(?:[.·…]\s?){3,}\s*(\d{1,4}|[ivxlc]+)$/i;

function tocLine(l: Line, edge?: number): { title: string; folio: string } | null {
  const last = l.segs[l.segs.length - 1].text;
  if (l.segs.length > 1 && FOLIO.test(last)) {
    const title = l.segs.slice(0, -1).map(s => s.text).join(' ').replace(/(?:\s?[.·…]){2,}\s*$/, '').trim();
    return /\p{L}/u.test(title) ? { title, folio: last } : null;
  }
  // a long title can run up to its number: it still ends where the other numbers do
  const close = edge !== undefined && Math.abs(l.x1 - edge) < 3 ? /^(.*\p{L}.*?) (\d{1,4})$/u.exec(lineText(l)) : null;
  const m = close ?? LEADERS.exec(lineText(l));
  return m && /\p{L}/u.test(m[1]) ? { title: m[1], folio: m[2] } : null;
}

/** Entries of a printed table of contents near the front, with its centred part names. */
function readContents(pages: readonly PdfPage[], body: number): { entries: TocEntry[]; pages: number[] } {
  const limit = Math.min(pages.length, Math.max(40, Math.ceil(pages.length * 0.08)));
  const found: number[] = [];
  for (let i = 0; i < limit; i++) {
    const n = pages[i].lines.filter(l => tocLine(l)).length;
    if (n >= 5 || (found.length && found[found.length - 1] === i - 1 && n >= 2)) found.push(i);
    else if (found.length) break;
  }
  const entries: TocEntry[] = [];
  let group: string | undefined, pending: { title: string; x: number }[] = [];
  for (const i of found) {
    const p = pages[i];
    const rows = p.lines.filter(l => tocLine(l));
    const left = quantile(rows.map(l => l.x0), 0.05);
    const edge = median(rows.map(l => l.x1));
    let groupLine: Line | null = null;
    for (const l of p.lines) {
      const hit = tocLine(l, edge);
      const text = lineText(l);
      const level = (x: number): Level => (x > left + l.size * 0.8 ? 2 : 1);
      if (hit) {
        for (const q of pending) entries.push({ title: q.title, folio: hit.folio, level: level(q.x), group });
        pending = [];
        entries.push({ title: hit.title, folio: hit.folio, level: level(l.x0), group });
        continue;
      }
      if (!/\p{L}/u.test(text) || text.length >= 70 || /contents$/.test(key(text))) continue;
      const centred = Math.abs((l.x0 + l.x1) / 2 - p.width / 2) < p.width * 0.08 && l.x0 > left + l.size * 2;
      if (centred) {
        // two centred lines together are one part name
        group = group && groupLine && groupLine.y - l.y < l.size * 1.8 ? group + ' ' + text : text;
        groupLine = l; pending = [];
      } else if (l.size <= body * 1.2) pending.push({ title: text, x: l.x0 });
    }
  }
  return { entries, pages: found };
}

/** Contents entries placed on pages: by the file's page labels or the offset of its printed numbers,
 *  then nudged to the page that actually prints the title. */
function placeContents(entries: TocEntry[], drafts: readonly Draft[][], labels: readonly string[] | null, offset: number | null): PdfMark[] {
  const byLabel = new Map<string, number>();
  labels?.forEach((l, i) => { if (!byLabel.has(l.toLowerCase())) byLabel.set(l.toLowerCase(), i); });
  const out: PdfMark[] = [];
  let at = 0;
  for (const e of entries) {
    let page = byLabel.get(e.folio.toLowerCase());
    if (page === undefined && /^\d+$/.test(e.folio)) page = Number(e.folio) + (offset ?? -1);
    if (page === undefined || page < 0 || page >= drafts.length || page < at - 1) continue;
    const want = key(e.title);
    const prints = (i: number) => !!drafts[i]?.slice(0, 14).some(d => {
      const b = key(d.x);
      return b.length > 3 && b.length < want.length * 2.5 && (b.includes(want) || (want.includes(b) && b.length > want.length * 0.6));
    });
    if (!prints(page)) { if (prints(page + 1)) page++; else if (prints(page - 1)) page--; }
    at = page;
    out.push({ page, label: asTitle(e.title), level: e.level, group: e.group ? asTitle(e.group) : undefined });
  }
  return out;
}

/* ---- the document ------------------------------------------------------------ */

/** Overlapping stretches made into one run of stretches, each with all its styles. */
function flatten(spans: readonly Span[]): Span[] {
  const cuts = [...new Set(spans.flatMap(([a, b]) => [a, b]))].sort((a, b) => a - b);
  const out: Span[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    const style = spans.reduce((s, [x, y, st]) => (x <= a && y >= b ? s | st : s), 0);
    if (style) out.push([a, b, style]);
  }
  return out;
}

function toBlock(d: Draft, body: number, head: { level: Level; quiet: boolean } | null): Block {
  // a block already set whole in small capitals needs no stretches for them
  const spans = flatten(d.spans.map(([a, b, s]): Span => [a, b, d.smallCaps ? s & 3 : s]));
  return {
    k: head ? 'h' : d.num ? 'v' : 'p',
    x: d.x,
    ...(d.num ? { n: d.num } : {}),
    ...(d.indent ? { i: d.indent } : {}),
    ...(d.align ? { a: d.align } : {}),
    ...(d.r ? { r: d.r, ...(d.rc ? { rc: 1 as const } : {}) } : {}),
    ...(d.size >= body * 1.22 ? { z: 2 as const } : d.size >= body * 1.08 ? { z: 1 as const } : d.size <= body * 0.85 ? { z: -1 as const } : {}),
    ...(d.smallCaps ? { c: 1 as const } : d.tracked ? { w: 1 as const } : {}),
    ...(d.tight ? { t: 1 as const } : {}),
    ...(d.firstIndent ? { fi: 1 as const } : {}),
    ...(spans.length ? { s: spans } : {}),
    ...(head ? { l: head.level, ...(head.quiet ? { q: 1 as const } : {}) } : {}),
  };
}

/** A title from the opening page, for a file that carries none: its largest lines. */
function openingTitle(page: PdfPage | undefined, body: number): string {
  if (!page?.lines.length) return '';
  const max = Math.max(...page.lines.map(l => l.size));
  if (max < body * 1.4) return '';
  let a = page.lines.findIndex(l => l.size === max), b = a;
  const part = (l: Line, m: Line) => l.size >= max * 0.65 && Math.abs(l.y - m.y) < max * 2.6;
  while (a > 0 && part(page.lines[a - 1], page.lines[a])) a--;
  while (b + 1 < page.lines.length && part(page.lines[b + 1], page.lines[b])) b++;
  const t = page.lines.slice(a, b + 1).map(lineText).join(' ').replace(/\s+/g, ' ').trim();
  const division = /^(chapter|part|section|book|article|appendix|contents|table of contents)\b|^\d+[.)]?\s|^arxiv:/i;
  return t.length >= 3 && t.length <= 90 && /\p{L}{3}/u.test(t) && !division.test(t) ? asTitle(t) : '';
}

export interface PdfInfo { fallbackTitle: string; title?: string; author?: string; labels: string[] | null; bookmarks: PdfMark[]; smallCaps?: ReadonlySet<string> }

/** Turn the letter drawings found to be small capitals into style spans. */
function markSmallCaps(pages: readonly PdfPage[], small: ReadonlySet<string>) {
  if (!small.size) return;
  for (const p of pages) for (const l of p.lines) for (const s of l.segs) {
    let start = -1, end = -1;
    const close = () => { if (start >= 0) s.spans.push([start, end, 4]); start = -1; };
    for (let i = 0; i < s.text.length; i++) {
      if (small.has(s.forms[i])) { if (start < 0) start = i; end = i + 1; }
      else if (/[\p{L}\p{N}]/u.test(s.text[i])) close();
    }
    close();
  }
}

export function layoutPdf(input: readonly PdfPage[], info: PdfInfo): RawDocument {
  markSmallCaps(input, info.smallCaps ?? new Set());
  const body = bodySize(input);
  const { pages, running, offset } = stripRunning(input, info.labels, body);
  const m = metrics(pages, body);
  const drafts = pages.map((p, i) => pageDrafts(p, i, m));
  const ranks = drafts.map(ds => ds.map(d => headingRank(d, body)));

  // a small heading printed over and over (a speaker's name, "Notes") is styled but not listed
  const repeats = new Map<string, number>();
  drafts.forEach((ds, i) => ds.forEach((d, j) => { if (ranks[i][j] === 3) repeats.set(key(d.x), (repeats.get(key(d.x)) ?? 0) + 1); }));
  const often = Math.max(6, pages.length * 0.012);

  let marks = info.bookmarks;
  const contents = readContents(pages, body);
  const placed = marks.length ? [] : placeContents(contents.entries, drafts, info.labels, offset);
  if (placed.length >= 5) marks = placed;
  const tocPages = new Set(placed.length >= 5 ? contents.pages : []);
  const byPage = new Map<number, PdfMark[]>();
  for (const k of marks) { const list = byPage.get(k.page); if (list) list.push(k); else byPage.set(k.page, [k]); }

  // where each part begins, taking in the title leaf that stands before it
  const starts = new Map<number, string>();
  let group: string | undefined;
  for (const k of marks) {
    if (!k.group || k.group === group) continue;
    group = k.group;
    const name = key(group);
    const leaf = (i: number) => !byPage.has(i) && (!drafts[i].length || (drafts[i].reduce((n, d) => n + d.x.length, 0) < 80 && drafts[i].some(d => key(d.x).length > 3 && name.includes(key(d.x)))));
    let at = k.page;
    while (at > 0 && k.page - at < 3 && leaf(at - 1)) at--;
    starts.set(at, group);
  }

  let largest = 0;
  drafts.forEach((ds, i) => ds.forEach((d, j) => { if (ranks[i][j] === 2) largest = Math.max(largest, d.size); }));

  group = undefined;
  let listed = marks.length;
  const sections: RawSection[] = drafts.map((ds, i) => {
    group = starts.get(i) ?? group;
    const here = byPage.get(i);
    const named = new Set(here?.map(k => key(k.label)));
    let heading = here?.[0].label;
    let level: Level = here?.[0].level ?? 2;
    const blocks = ds.map((d, j) => {
      // on a contents page a number run up against its title is still the page number
      const folio = tocPages.has(i) && !d.r ? /^(.*\p{L}.*?) (\d{1,4})$/u.exec(d.x) : null;
      if (folio) { d.x = folio[1]; d.r = folio[2]; d.spans = d.spans.map(([a, b, s]): Span => [a, Math.min(b, d.x.length), s]); }
      const rank = tocPages.has(i) ? null : ranks[i][j];
      if (!rank) return toBlock(d, body, null);
      const k = key(d.x);
      let quiet = named.has(k) || (rank === 3 && (repeats.get(k) ?? 0) > often);
      // with no bookmarks or contents, the large headings are the sections
      if (!marks.length && !quiet && rank === 2 && !heading) {
        heading = asTitle(d.x); level = d.size >= largest * 0.92 ? 1 : 2; quiet = true; listed++;
      }
      if (!quiet) listed++;
      return toBlock(d, body, { level: rank, quiet });
    });
    // the page's own head and foot, set as the source set them
    const column = columns(pages[i], i, m);
    const own = (l: Line): Block => ({ ...toBlock(draft(l, column(l), body, pages[i].width), body, null), f: 1 });
    const head = running[i].filter(l => l.y > pages[i].height / 2).map(own);
    const foot = running[i].filter(l => l.y <= pages[i].height / 2).map(own);
    const printed = [...head, ...blocks, ...foot];
    return {
      pos: i, heading, level, quiet: true, group,
      marks: here?.slice(1).map(k => ({ label: k.label, level: k.level })),
      blocks: printed.length ? printed : [{ k: 'p', x: '' }],
    };
  });

  const given = info.title?.trim();
  const junk = !given || /\.(indd|qxd|docx?|pdf|tex|pages)$|^(untitled|microsoft word|slide \d)/i.test(given);
  return {
    title: (junk ? openingTitle(pages.slice(0, 5).find(p => p.lines.length), body) || info.fallbackTitle.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() : given) || 'Untitled',
    author: info.author?.trim() || undefined,
    source: 'PDF file', sections, pageCount: pages.length,
    pageLabels: info.labels ?? undefined,
    pageLabeling: info.labels ? 'The PDF’s own page labels' : 'PDF page numbers',
    // a book with real headings needs no sentences quoted from it in the magnifier
    noExcerpts: listed >= Math.max(3, pages.length / 20),
  };
}
