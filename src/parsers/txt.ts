/** Plain text: the structure the file itself shows. Named divisions, numbered and capitalised lines
 *  and underlines are headings; a short title-like line is one only when it stands alone over real
 *  text. Running headers and page marks stay where they stand but take no part in any of that; hard
 *  wraps are joined, verse and lists keep their lines. Only long stretches without a heading are labelled by a quoted sentence. */
import { WORDS_PER_PAGE, type RawDocument, type RawSection } from '../engine/assemble';
import type { Block, Level } from '../engine/schema';
import { countWords, headingLevel } from '../engine/text';
import { GUTENBERG_END, GUTENBERG_START, ITALIC, Rich, structured } from './structure';

/** `before`/`after`: running heads and page marks around the chunk; `cut`: half of a sentence parted by one */
interface Chunk { lines: string[]; blankBefore: boolean; before?: string[]; after?: string[]; cut?: boolean }

/** put in front of a line that is a running head, foot or page mark */
const APART = '\u0001';
const apart = (l: string) => l.startsWith(APART);
const printed = (x: string): Block => ({ k: 'p', x: x.slice(1).trim(), f: 1 });

const RULE = /^\s*([=\-~^])\1{2,}\s*$/;
const PAGE_MARK = /^\s*(\[+\s*page\s[^\]]*\]+|-+\s*\d{1,4}\s*-+)\s*$/i;
const BULLET = /^([-*+•‣◦]|\(?(\d{1,3}|[a-z]|[ivxl]{2,5})\)|\d{1,3}\.)\s+\S/;
const LEADERS = /(\.\s?){4,}\s*\d+\s*$/;
const STRONG = /^\[?(book|part|subpart|title|volume|division|subtitle|chapter|subchapter|article|appendix|section|sec\.|§|essay|act|canto|letter|lecture)\s*(\d+[A-Z]{0,2}\b|[IVXLC]+\b|one\b|two\b|three\b|four\b|five\b|[A-Z]\b)/i;

const SERIES = /^\p{Lu}[\p{L} ]{1,40}\.?\s(No\.|Number|#)\s*\d{1,4}\.?$/u;

const indentOf = (l: string) => l.length - l.trimStart().length;

/** Lines that open or close many pages (running titles, "[Page 3]") are furniture: marked, so that
 *  they are printed but never read as headings or joined into a paragraph. */
function markFurniture(text: string): string[] {
  const pages = text.split('\f').map(p => p.split('\n'));
  if (pages.length > 3) {
    const key = (l: string) => l.trim().replace(/\d+/g, '#').replace(/\s+/g, ' ');
    const edges = (lines: string[]) => {
      const full = lines.map((l, i) => [l, i] as const).filter(([l]) => l.trim());
      return [...full.slice(0, 2), ...full.slice(-2)];
    };
    const seen = new Map<string, number>();
    for (const p of pages) for (const k of new Set(edges(p).map(([l]) => key(l)))) seen.set(k, (seen.get(k) ?? 0) + 1);
    const often = Math.max(3, pages.length * 0.3);
    let before = '';
    pages.forEach((p, n) => {
      const drop = new Set(edges(p).filter(([l]) => l.trim().length <= 90 && seen.get(key(l))! >= often).map(([, i]) => i));
      const text = p.flatMap((l, i) => (!drop.has(i) && l.trim() ? [i] : []));
      // close the gap the page break left, so a sentence cut by it is joined again
      const kept = p.flatMap((l, i) => (drop.has(i) && l.trim() ? [APART + l] : i >= text[0] && i <= text[text.length - 1] ? [l] : []));
      const runsOn = /[a-z,;-]$/.test(before) && /^\s*[a-z(]/.test(p[text[0]] ?? '');
      if (text.length) before = p[text[text.length - 1]].trim();
      pages[n] = n && !runsOn ? ['', ...kept] : kept;
    });
  }
  return pages.flat().map(l => (PAGE_MARK.test(l) && !apart(l) ? APART + l : l));
}

function chunksOf(lines: string[]): Chunk[] {
  const out: Chunk[] = [];
  let cur: string[] = [], blank = true, held: string[] = [], last = '', cut = false;
  const end = () => {
    if (!cur.length) return;
    out.push({ lines: cur, blankBefore: blank, ...(held.length ? { before: held } : {}), ...(cut ? { cut } : {}) });
    cur = []; held = []; cut = false; blank = false;
  };
  for (const l of lines) {
    if (apart(l)) { end(); held.push(l); continue; }
    if (l.trim()) {
      if (!cur.length && held.length && /[a-z,;-]$/.test(last) && /^\s*[a-z(]/.test(l)) {
        cut = true;
        const half = out[out.length - 1];
        if (half?.lines.length === 1) half.cut = true;
      }
      cur.push(l.replace(/\s+$/, ''));
      last = l.trim();
      continue;
    }
    end();
    blank = true;
  }
  end();
  if (held.length && out.length) out[out.length - 1].after = held;
  return out;
}

interface Shape { width: number; indent: number }

/** The wrap width and the usual indent of body text. */
function shapeOf(chunks: Chunk[]): Shape {
  const lengths: number[] = [];
  const indents = new Map<number, number>();
  for (const c of chunks) {
    if (c.lines.length < 2) continue;
    for (const l of c.lines) {
      lengths.push(l.length);
      indents.set(indentOf(l), (indents.get(indentOf(l)) ?? 0) + 1);
    }
  }
  lengths.sort((a, b) => a - b);
  return {
    width: Math.max(60, lengths[Math.floor(lengths.length * 0.9)] ?? 72),
    indent: [...indents].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0,
  };
}

/** Lines that were broken on purpose (verse, addresses, listings), not wrapped by width. */
function keepsLines(lines: string[], { width }: Shape): boolean {
  if (lines.length < 2 || width > 140) return false;
  const inner = lines.slice(0, -1).map(l => l.trim());
  const short = inner.filter(l => l.length < width * 0.66).length;
  if (short > inner.length * 0.6) return true;
  // poetry with longer lines: every line starts with a capital and stops short of the margin
  const capitals = lines.filter(l => /^\s*["“‘'(]?\p{Lu}/u.test(l)).length;
  return lines.length > 2 && capitals === lines.length && inner.filter(l => l.length < width - 8).length > inner.length * 0.5;
}

/** A diagram or table drawn with characters. */
function drawn(lines: string[]): boolean {
  if (lines.length < 2) return false;
  return lines.filter(l => /[-=]{3,}\+|\+[-=]{3,}|\|.*\||\S {4,}\S.* {4,}\S/.test(l)).length >= lines.length * 0.5;
}

/** Gutenberg's underscores for italics. */
function styled(text: string): Block {
  const rich = new Rich();
  text.split(/(?<![\p{L}\p{N}_])_(?![\s_])([^_]{1,400}?)(?<![\s_])_(?![\p{L}\p{N}_])/u).forEach((part, i) => rich.push(part, i % 2 ? ITALIC : 0));
  const { x, s } = rich.take();
  return { k: 'p', x, ...(s ? { s } : {}) };
}

/** One blank-separated stretch of body text as blocks. */
function blocksOf(lines: string[], shape: Shape): Block[] {
  const out: Block[] = [];
  if (drawn(lines)) {
    const cut = Math.min(...lines.map(indentOf));
    return lines.map(l => ({ k: 'pre', x: l.slice(cut) }));
  }
  if (lines.some(l => LEADERS.test(l))) return lines.map(l => ({ k: 'row', x: l.trim().replace(/\s*(\.\s?){3,}\s*/, ' · ') }));

  const base = Math.min(...lines.map(indentOf));
  if (BULLET.test(lines[0].trim()) && (lines.length === 1 || lines.filter(l => BULLET.test(l.trim())).length > 1)) {
    let item = '', depth = 0;
    const push = () => { if (item) out.push({ ...styled(item), k: 'li', ...(depth ? { i: depth } : {}) }); item = ''; };
    for (const l of lines) {
      if (BULLET.test(l.trim())) {
        push();
        depth = Math.min(3, Math.floor((indentOf(l) - base) / 2));
        item = l.trim().replace(/^[-*+‣◦]\s+/, '• ');
      } else item += ` ${l.trim()}`;
    }
    push();
    return out;
  }

  // paragraphs marked by an indented first line, with no blank line between
  const firsts = lines.filter((l, i) => i && indentOf(l) > base + 1 && indentOf(lines[i - 1]) === base).length;
  const groups: string[][] = [[]];
  lines.forEach((l, i) => {
    const opens = firsts >= 2 && i && indentOf(l) > base + 1;
    // a file with one paragraph per line: long lines that end a sentence are their own
    const own = i && lines[i - 1].length > 160 && /[.!?]["'”’]?$/.test(lines[i - 1]);
    if (opens || own) groups.push([]);
    groups[groups.length - 1].push(l.trim());
  });
  for (const g of groups) {
    const verse = keepsLines(g, shape);
    // a word broken at a hyphen is joined without a space
    const text = verse ? g.join('\u2028') : g.reduce((a, l) => (!a ? l : /\p{L}-$/u.test(a) && /^\p{Ll}/u.test(l) ? a + l : `${a} ${l}`), '');
    out.push(styled(text));
  }
  return out;
}

interface Candidate { text: string; level: Level; strong: boolean; rest: string[] }

/** Whether a stretch is, or begins with, a heading. */
function candidate(c: Chunk, shape: Shape): Candidate | null {
  if (c.cut) return null;
  const [first, second] = c.lines;
  const t = first.trim();
  // "FEDERALIST No. 10", "No. 10 — On Factions": a numbered piece in a series
  if (c.lines.length === 1 && c.blankBefore && t.length <= 160 && (SERIES.test(t) || /^No\.\s*\d{1,4}\s*[—–:-]\s*\p{Lu}/u.test(t))) return { text: t, level: 1, strong: true, rest: [] };
  if (second && RULE.test(second) && t.length <= 90 && !RULE.test(first)) {
    return { text: t, level: second.trim()[0] === '=' ? 1 : 2, strong: true, rest: c.lines.slice(2) };
  }
  if (/\s=\s/.test(t)) return null; // a formula or a grammar rule
  const wrapped = shape.width <= 140;
  if (LEADERS.test(t) || (wrapped && !c.blankBefore)) return null;
  const centred = indentOf(first) > shape.indent + 4;
  // body text set in from the margin: headings sit further out, or are centred
  const inset = shape.indent >= 2 && indentOf(first) >= shape.indent && !centred;
  const level = (s: string) => headingLevel(s.slice(0, 85).replace(/[.]+$/, ''));

  if (c.lines.length <= 3) {
    // inline editorial notes are not part of a heading's name
    const joined = c.lines.map(l => l.trim()).join(' ').replace(/<<[^>]*>>/g, ' ').replace(/\s+/g, ' ').trim();
    const caps = !/\p{Ll}/u.test(joined);
    const named = STRONG.test(joined) && !/[,;:]$/.test(joined);
    // a section's title may run long when it does not end like a sentence
    const one = joined.length <= 90 || (joined.length <= 160 && !/[.!?]$/.test(joined) && /^(§|sec\.|section)/i.test(joined));
    if (named && (c.lines.length === 1 ? one : caps && joined.length <= 160)) {
      const lvl = level(joined) ?? (/^(division|subtitle|letter|canto|lecture)/i.test(joined) ? 1 : 2);
      return { text: joined, level: lvl, strong: true, rest: [] };
    }
    if (c.lines.length > 1) {
      // a named division line with its title on the next
      if (STRONG.test(t) && t.length <= 30 && c.lines.length === 2 && second.trim().length <= 70 && !/[.,;]$/.test(second.trim())) {
        return { text: joined, level: level(t) ?? 2, strong: true, rest: [] };
      }
      if (!(caps && centred && joined.length <= 90)) return null;
    }
    const lvl = level(joined);
    if (lvl === null || joined.length > 90) return null;
    const numbered = /^(\d+(\.\d+)*|[IVXLC]+)[.)]?\s/.test(joined);
    const allCaps = caps && joined.replace(/[^\p{L}]/gu, '').length >= 4 && joined.split(' ').length <= 12;
    if (inset && !allCaps) return null;
    // quoted lines, signatures and numbered sentences are not headings
    if (!named && (/^["“‘']/.test(joined) || /[.!?]["'”’_)]+$/.test(joined) || (numbered && /[.!?;:,]\)?$/.test(joined)))) return null;
    // a year opening a line is not a section number
    if (!named && /^(1[6-9]|20)\d\d\b/.test(joined)) return null;
    return { text: joined, level: lvl, strong: named || allCaps || numbered, rest: [] };
  }
  // a named division line directly over its text
  if (STRONG.test(t) && t.length <= 70 && !/[.,;:]$/.test(t) && (second.length < shape.width * 0.5 || indentOf(second) !== indentOf(first))) {
    return { text: t, level: level(t) ?? 2, strong: true, rest: c.lines.slice(1) };
  }
  return null;
}

const VERSE = /^([\p{Lu}\d]{2,5}) (\d{1,3}):(\d{1,3}) (.+)$/u;

/** Scripture and other texts kept one numbered verse per line ("GEN 1:1 In the…"): a heading for
 *  each chapter. Only when nearly every line is in that form. */
function verses(lines: string[], title: string): RawDocument | null {
  const full = lines.filter(l => l.trim() && !apart(l));
  if (full.length < 10) return null;
  const parts = full.map(l => VERSE.exec(l.trim()));
  if (parts.filter(Boolean).length < full.length * 0.95) return null;
  const sections: RawSection[] = [];
  let at = '';
  let i = 0, held: Block[] = [];
  lines.filter(l => l.trim()).forEach(line => {
    if (apart(line)) { if (sections.length) sections[sections.length - 1].blocks.push(printed(line)); else held.push(printed(line)); return; }
    const m = parts[i++];
    const chapter = m ? m[1] + ' ' + m[2] : at;
    if (chapter !== at || !sections.length) { at = chapter; sections.push({ ...(at ? { heading: at, level: 2 as Level } : {}), blocks: [] }); }
    sections[sections.length - 1].blocks.push(...held.splice(0));
    sections[sections.length - 1].blocks.push(m ? { k: 'v', n: m[3], x: m[4] } : { k: 'p', x: line.trim() });
  });
  return { title, source: 'Plain text file', sections, ...structured(sections) };
}

/** "(a) General rule" on its own line, or run in before its text with a dash. */
const SUB_ALONE = /^\(([a-z]{1,2})\)\s+\p{Lu}[^.;:!?]{1,80}$/u;
const SUB_RUN_IN = /^(\(([a-z]{1,2})\)\s+\p{Lu}[^.;:!?]{1,80})\.?\s?(?:—|--)\s*(\S[\s\S]*)$/u;

const NUMERALS: Record<string, string> = { i: 'h', v: 'u', x: 'w' };

/** Subsection headings of statutes and regulations. Only where a document has both an "(a)" and a
 *  "(b)" of this kind, so a stray bracketed letter stays text. */
function subsections(sections: RawSection[]): void {
  const letter = (b: Block) => {
    if (b.k !== 'p' && b.k !== 'li') return null;
    const found = SUB_ALONE.exec(b.x)?.[1] ?? SUB_RUN_IN.exec(b.x)?.[2] ?? null;
    // "(ii)" and "(iv)" number clauses, well below a subsection
    return found === 'ii' || found === 'iv' || found === 'vi' || found === 'xi' ? null : found;
  };
  const seen = new Set<string>();
  for (const s of sections) for (const b of s.blocks) { if (b.f) continue; const l = letter(b); if (l) seen.add(l); }
  if (!seen.has('a') || !seen.has('b')) return;
  let last = '';
  for (const s of sections) {
    s.blocks = s.blocks.flatMap((b): Block[] => {
      const l = b.f ? null : letter(b);
      // "(i)", "(v)" and "(x)" are clause numbers unless the letter before them was just used
      if (!l || (l in NUMERALS && last !== NUMERALS[l])) return [b];
      last = l;
      if (SUB_ALONE.test(b.x)) return [{ k: 'h', x: b.x }];
      // styled spans are counted from the start of the block, so only unstyled ones are parted
      const run = SUB_RUN_IN.exec(b.x)!;
      return b.s ? [b] : [{ k: 'h', x: run[1] }, { k: 'p', x: run[3] }];
    });
  }
}

/** A title page's imprint (publisher, street, printer) reads as capitalised headings. Those are
 *  dropped before the first named part and at the very end; so is a contents column's "Page". */
const IMPRINT = /\b(press|publishers?|publishing|printers?|printed|street|road|house|company|& co|copyright)\b|^\d+\s+\p{Lu}/iu;
function titlePage(found: (Candidate | null)[]): void {
  const first = found.findIndex(f => f && /^(chapter|book|part|preface|introduction|letter|canto|prologue)\b/i.test(f.text));
  const last = found.reduce((at, f, i) => (f ? i : at), -1);
  found.forEach((f, i) => {
    if (!f || f.rest.length || STRONG.test(f.text)) return;
    const front = first >= 0 && i < first;
    if (/^page\.?$/i.test(f.text) || ((front || i === last) && IMPRINT.test(f.text)) || (front && /^by\s+\S.{0,60}$/i.test(f.text))) found[i] = null;
  });
}

export function parseText(input: string, title: string, wordsPerPage = WORDS_PER_PAGE): RawDocument {
  const lines = markFurniture(input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    '));

  const byVerse = verses(lines, title);
  if (byVerse) return byVerse;

  // Gutenberg's wrapper is read for the title and author, then left out
  const from = lines.findIndex(l => GUTENBERG_START.test(l));
  let to = lines.findIndex((l, i) => i > from && GUTENBERG_END.test(l));
  if (to < 0) to = lines.length;
  let author: string | undefined, name = title;
  for (const l of lines.slice(0, Math.max(0, from))) {
    name = /^Title:\s*(.+)$/.exec(l)?.[1].trim() ?? name;
    author = /^Author:\s*(.+)$/.exec(l)?.[1].trim() ?? author;
  }

  const chunks = chunksOf(lines.slice(from + 1, to));
  const shape = shapeOf(chunks);
  const found = chunks.map(c => candidate(c, shape));
  // one capitalised word turning up again and again is a signature or a running mark
  const repeats = new Map<string, number>();
  for (const f of found) if (f) repeats.set(f.text, (repeats.get(f.text) ?? 0) + 1);
  found.forEach((f, i) => { if (f && !f.rest.length && /^\p{Lu}+\.?$/u.test(f.text) && repeats.get(f.text)! >= 4) found[i] = null; });
  titlePage(found);
  // Which candidates stand: a long run of headings with nothing between them is a listing, and a
  // weak one must sit alone over real text.
  const bare = (i: number) => !!found[i] && !found[i]!.rest.length;
  for (let i = 0; i < found.length;) {
    if (!bare(i)) { i++; continue; }
    let j = i;
    while (bare(j + 1)) j++;
    // divisions stack (title, chapter, part, section); a contents listing runs much longer
    if (j - i >= 7) for (let k = i; k <= j; k++) found[k] = null;
    i = j + 1;
  }
  const real = (i: number) => !!chunks[i] && !found[i] && (chunks[i].lines.length > 1 || countWords(chunks[i].lines[0]) >= 12);
  const kept = found.map((f, i) => (f && !f.strong && !(real(i + 1) && !(found[i - 1] && !found[i - 1]!.strong)) ? null : f));
  const strong = kept.filter(f => f?.strong).length;

  // a numbered piece's own title, on the lines below its number, joins the heading
  kept.forEach((f, i) => {
    const next = chunks[i + 1];
    if (!f || f.rest.length || !next || next.lines.length > 2 || !SERIES.test(f.text)) return;
    const line = next.lines.map(l => l.trim()).join(' ');
    if (line.length > 160 || /[.!?,;:]$/.test(line)) return;
    f.text = f.text + ' — ' + line;
    next.lines = [];
    kept[i + 1] = null;
  });

  const sections: RawSection[] = [];
  let cur: RawSection = { blocks: [] }, words = 0, level: Level = 2;
  const push = () => { if (cur.blocks.length || cur.heading) sections.push(cur); };
  const add = (b: Block) => {
    if (words >= wordsPerPage) { push(); cur = { level, blocks: [] }; words = 0; }
    cur.blocks.push(b);
    words += b.f ? 0 : countWords(b.x);
  };
  // added directly, so that a page mark never opens a new stretch
  const keep = (marks?: string[]) => { for (const m of marks ?? []) cur.blocks.push(printed(m)); };
  const open = (heading: string, l: Level) => {
    // a running head before the first words belongs to the first section, not to one of its own
    const lead = !sections.length && !cur.heading && cur.blocks.every(b => b.f) ? cur.blocks : [];
    if (!lead.length) push();
    level = l; cur = { heading, level: l, blocks: lead }; words = 0;
  };
  chunks.forEach((c, i) => {
    // a chunk whose lines joined the heading above it still has its page marks
    keep(c.before);
    if (!c.lines.length) { keep(c.after); return; }
    const f = kept[i];
    // among many named divisions, a short title is a heading under them
    // brackets left by an illustration note, and italic underscores, are not part of a title
    if (f) open(f.text.replace(/^_+|_+$/g, '').replace(/\s*\]+$/, (m) => (f.text.includes('[') ? m : '')), !f.strong && strong >= 5 && f.level < 2 ? 2 : f.level);
    const rest = f ? f.rest : c.lines;
    if (rest.length && !(rest.length === 1 && /^\s*([*~_\-=#]\s*){3,}$/.test(rest[0]))) for (const b of blocksOf(rest, shape)) add(b);
    // a line of stars or dashes on its own is a break in the text, and is printed as it stands
    else for (const l of rest) add({ k: 'p', x: l.trim() });
    keep(c.after);
  });
  push();
  subsections(sections);
  return { title: name, ...(author ? { author } : {}), source: 'Plain text file', sections, ...structured(sections) };
}
