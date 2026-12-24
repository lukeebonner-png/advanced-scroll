/** What the non-PDF parsers share. A parser reads its format into a flat list of items (headings with
 *  a depth, and blocks of text); this turns them into sections. Real structure always wins: visual
 *  headings are only looked for when a document declares (almost) none, and quoted sentences only
 *  fill long stretches without a heading. */
import type { RawDocument, RawSection } from '../engine/assemble';
import type { Block, BlockKind, Level } from '../engine/schema';
import { headingLevel } from '../engine/text';

export const ITALIC = 1, BOLD = 2, SMALL_CAPS = 4;
export type Spans = NonNullable<Block['s']>;

export interface Item {
  k: BlockKind;
  x: string;
  s?: Spans;
  i?: number;
  /** a heading the document declares, 1 the outermost */
  h?: number;
  /** a heading that is shown but left out of the outline (editorial notes, bylines) */
  q?: 1;
  /** the source's own running head, foot or page number (see Block.f) */
  f?: 1;
  /** read from inside a page header or footer element */
  r?: 1;
  /** how a short paragraph is set, for documents that style headings by hand; size is relative to the body text */
  look?: { size: number; bold: boolean };
}

/** Collects styled pieces of one block; collapses white space but keeps deliberate line breaks. */
export class Rich {
  private parts: [string, number][] = [];
  /** nothing but collapsible white space so far */
  get blank(): boolean {
    return this.parts.every(([t]) => /^[ \t\r\n\f]*$/.test(t));
  }
  push(text: string, style = 0): void {
    if (text) this.parts.push([text, style]);
  }
  take(keepSpace = false): { x: string; s?: Spans } {
    let x = '';
    const s: Spans = [];
    let gap = '';
    for (const [text, style] of this.parts) {
      for (const piece of keepSpace ? [text] : text.split(/([ \t\r\n\f]+)/)) {
        if (!piece) continue;
        if (!keepSpace && /^[ \t\r\n\f]+$/.test(piece)) { if (gap !== '\n') gap = ' '; continue; }
        if (piece === '\u2028') { gap = '\n'; continue; }
        const lines = piece.split('\u2028');
        for (let n = 0; n < lines.length; n++) {
          if (n) gap = '\n';
          if (!lines[n]) continue;
          if (gap && x) {
            // a space inside one styled stretch belongs to it
            const last = s[s.length - 1];
            x += gap;
            if (style && last && last[2] === style && last[1] === x.length - 1) last[1] = x.length;
          }
          gap = '';
          const from = x.length;
          x += lines[n];
          if (style) {
            const last = s[s.length - 1];
            if (last && last[2] === style && last[1] === from) last[1] = x.length;
            else s.push([from, x.length, style]);
          }
        }
      }
    }
    this.parts = [];
    return { x, ...(s.length ? { s } : {}) };
  }
}

/** A line break that survives white-space collapsing in Rich. */
export const BREAK = '\u2028';

const DIVISION = /^(book|part|title|volume|division|subtitle|chapter|article|appendix|section|sec\.|§|canto|letter|lecture)\s*([\dIVXLC]+\b|one\b|two\b|three\b)/i;

/** A short paragraph that could be a heading someone made by hand. */
function handMade(it: Item): number {
  if (it.h || it.f || it.k !== 'p' || !it.x || it.x.includes('\n')) return 0;
  const words = it.x.split(/\s+/).length;
  if (it.x.length > 90 || words > 14 || /[,;:]$/.test(it.x) || !/[\p{L}\p{N}]/u.test(it.x)) return 0;
  const size = it.look?.size ?? 1;
  const numbered = DIVISION.test(it.x) && headingLevel(it.x) !== null;
  // larger type, or all of it in bold without ending like a sentence, or a named division
  if (size >= 1.15) return size + (it.look?.bold ? 0.01 : 0);
  if (it.look?.bold && !/[.!?]["'”’)]?$/.test(it.x.replace(/^(\d+|[IVXLC]+)\./, ''))) return 1;
  if (numbered) return 1;
  return 0;
}

/** Documents with no real headings (or a lone title) get theirs from how the text is set. Larger
 *  type ranks higher. A candidate needs ordinary text somewhere after it before the next of its rank. */
export function promoteHandMade(items: Item[]): Item[] {
  if (items.filter(it => it.h).length >= 2) return items;
  const score = items.map(handMade);
  // if most of the document is "headings", the styling is not telling them apart
  const found = score.filter(Boolean).length;
  if (!found || found > items.filter(it => !it.f).length * 0.4) return items;
  const ranks = [...new Set(score.filter(Boolean).map(v => Math.round(v * 20) / 20))].sort((a, b) => b - a);
  const base = items.some(it => it.h) ? 2 : 1;
  return items.map((it, i) => {
    if (!score[i]) return it;
    if (!items.slice(i + 1).some(n => !n.f)) return it;
    const depth = base + Math.min(2, ranks.indexOf(Math.round(score[i] * 20) / 20));
    return { ...it, h: depth, s: undefined };
  });
}

// ---------------------------------------------------------------- headings that are not places
/** "(1)", "(A)", "(ii)": levels of legal numbering below a subsection. */
const DEEP_ENUM = /^\[?\((\d{1,3}|[A-Z]{1,4}|[ivxl]{2,6})\)/;
const SUBSECTION_ENUM = /^\[?\(([a-z]{1,2})\)/;
/** A dense legal code repeats "(1) … (A) … (i)" headings thousands of times; past these counts they
 *  crowd out the sections a reader looks for. Small documents keep every heading. */
const DENSE_DEEP = 200, DENSE_SUB = 50;

const bare = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Marks headings the outline should not list: a byline, a wholly bracketed line, a quoted epigraph
 *  straight under another heading, a title said again at once, and (only in dense legal codes) the
 *  numbering levels below a subsection. The words stay where they are. */
export function quietHeadings(items: readonly Item[]): Item[] {
  let deep = 0, subs = 0;
  for (const it of items) if (it.h && !it.q) { if (DEEP_ENUM.test(it.x)) deep++; else if (SUBSECTION_ENUM.test(it.x)) subs++; }
  const dense = deep >= DENSE_DEEP && subs >= DENSE_SUB;
  let seen = 0, since = Infinity, before: { text: string; h: number } | undefined, letter = '';
  return items.map((it, n) => {
    if (!it.h) { if (!it.f) since += it.x.split(/\s+/).length; return it; }
    if (it.q) return it;
    const x = it.x.replace(/\s+/g, ' ').trim(), name = bare(x);
    const front = seen++ < 6;
    const low = SUBSECTION_ENUM.exec(x)?.[1] ?? '';
    // "(i)" straight after "(h)" is a subsection; anywhere else it is a numeral
    const numeral = low === 'i' && letter !== 'h';
    if (low && !numeral && !DEEP_ENUM.test(x)) letter = low;
    const quiet =
      (front && x.length <= 80 && /^by\s+\S/i.test(x)) ||
      (x.length > 20 && /^\(.*\)\.?$/.test(x)) ||
      (/^[“"]/.test(x) && !!items[n - 1]?.h) ||
      (!!before && before.h <= it.h + 1 && since < 800 && name.length > 5 && (before.text + ' ').startsWith(name + ' ')) ||
      (dense && (DEEP_ENUM.test(x) || numeral));
    if (quiet) return { ...it, q: 1 as const };
    before = { text: name, h: it.h };
    since = 0;
    return it;
  });
}

// ---------------------------------------------------------------- Project Gutenberg's wrapper
export const GUTENBERG_START = /^\*{3}\s*START OF (THE|THIS) PROJECT GUTENBERG/i;
export const GUTENBERG_END = /^(\*{3}\s*END OF (THE|THIS) PROJECT GUTENBERG|End of (the )?Project Gutenberg)/i;

/** The licence and notices around a Gutenberg book are not the book: cut at its own markers. */
export function stripGutenberg(items: Item[]): Item[] {
  const from = items.findIndex(it => GUTENBERG_START.test(it.x.trim()));
  let out = from >= 0 ? items.slice(from + 1) : items;
  const to = out.findIndex(it => GUTENBERG_END.test(it.x.trim()));
  if (to >= 0) out = out.slice(0, to);
  return out;
}

/** Sections open at the three outermost heading levels in use; deeper headings stay inside them.
 *  A document whose outermost heading is h3 or lower is shifted up to start at level 2. */
export function toSections(input: readonly Item[]): RawSection[] {
  const items = quietHeadings(input);
  const depths = items.flatMap(it => (it.h && !it.q ? [it.h] : []));
  const shift = depths.length ? Math.max(0, depths.reduce((a, b) => Math.min(a, b), 9) - 2) : 0;
  const sections: RawSection[] = [];
  let cur: RawSection = { blocks: [] };
  const push = () => { if (cur.blocks.length || cur.heading) sections.push(cur); };
  for (const it of items) {
    if (it.h) {
      const depth = it.h - shift;
      const text = it.x.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (it.q) { cur.blocks.push({ k: 'h', x: text, q: 1 }); continue; }
      if (depth <= 3) {
        // a running head before the first words belongs to the first section, not to one of its own
        const lead = !sections.length && !cur.heading && cur.blocks.every(b => b.f) ? cur.blocks : [];
        if (!lead.length) push();
        cur = { heading: text, level: Math.max(1, depth) as Level, blocks: lead };
      } else cur.blocks.push({ k: 'h', x: text });
      continue;
    }
    if (!it.x && it.k !== 'pre') continue;
    cur.blocks.push({ k: it.k, x: it.x, ...(it.s ? { s: it.s } : {}), ...(it.i ? { i: it.i } : {}), ...(it.f ? { f: 1 as const } : {}) });
  }
  push();
  return sections;
}

/** Pages a stretch may run without a heading before a sentence is quoted for it, once a document has
 *  headings of its own. Without them, every page gets one. */
export const EXCERPT_GAP = 6;

export function structured(sections: readonly RawSection[]): Pick<RawDocument, 'excerptGap'> {
  let n = 0;
  for (const s of sections) n += (s.heading ? 1 : 0) + s.blocks.filter(b => b.k === 'h' && !b.q).length;
  return n >= 3 ? { excerptGap: EXCERPT_GAP } : {};
}
