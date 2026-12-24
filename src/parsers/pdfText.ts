/** PDF text, put back the way the page sets it. Pure: no pdf.js import, so it can be tested with
 *  made-up geometry. Two steps: the glyph stream says where the real word breaks are (a letter-spaced
 *  line otherwise reads as one letter per word), and item positions say what makes a line. */

/** bits: 1 italic, 2 bold, 4 small capitals */
export type Span = [start: number, end: number, style: number];

export interface TextItem {
  str: string;
  transform: number[];
  height: number;
  width?: number;
  hasEOL?: boolean;
  /** 1 italic, 2 bold */
  style?: number;
  /** marked by the file as page furniture, not content */
  artifact?: boolean;
  /** set with letter-spacing */
  tracked?: boolean;
  /** alongside str: which drawing of each lower-case letter was used (see GlyphForms) */
  forms?: string;
}

export interface Segment { x0: number; x1: number; text: string; spans: Span[]; forms: string }

export interface Line {
  x0: number; x1: number; y: number; size: number;
  /** runs of text parted by a wide gap (a contents page number, a citation set flush right) */
  segs: Segment[];
  tracked: boolean;
  artifact: boolean;
  /** a small raised number opening the line */
  num?: string;
}

export const lineText = (l: Line) => l.segs.map(s => s.text).join(' ');

/* ---- word breaks from the glyph stream ---------------------------------- */

export interface GlyphStream {
  /** every printed character on the page, without spaces */
  text: string;
  /** before each character: a word break, none, or unknown (the pen was moved) */
  brk: (boolean | null)[];
  tracked: boolean[];
  forms: string;
}

interface Glyph { unicode?: string; isSpace?: boolean; originalCharCode?: number }

/** Small capitals reach the text as ordinary lower case. What gives them away is that one font draws
 *  the same letter from two different character codes. This notes each drawing seen, as one character
 *  per letter, so the whole document can be judged once it has all been read. */
export class GlyphForms {
  private ids = new Map<string, number>();
  private seen: { font: string; letter: string; plain: boolean; times: number }[] = [];
  mark(font: string, c: string, code: number | undefined): string {
    if (code === undefined || !/^\p{Ll}$/u.test(c)) return '\0';
    const key = font + ' ' + c + code;
    let id = this.ids.get(key);
    if (id === undefined) { id = this.seen.length; this.ids.set(key, id); this.seen.push({ font, letter: c, plain: code === c.codePointAt(0), times: 0 }); }
    this.seen[id].times++;
    return String.fromCharCode(id + 1);
  }
  /** the marks that stand for a small capital: a second drawing of a letter, in a font that has a
   *  second drawing for much of the alphabet */
  smallCaps(): Set<string> {
    // the usual drawing is the one coded as the letter itself, else the commonest
    const usual = new Map<string, number>();
    const rank = (id: number) => (this.seen[id].plain ? 1e12 : 0) + this.seen[id].times;
    this.seen.forEach((g, id) => { const k = g.font + ' ' + g.letter; const best = usual.get(k); if (best === undefined || rank(id) > rank(best)) usual.set(k, id); });
    const second: number[] = [], letters = new Map<string, Set<string>>();
    this.seen.forEach((g, id) => {
      if (usual.get(g.font + ' ' + g.letter) === id) return;
      second.push(id);
      (letters.get(g.font) ?? letters.set(g.font, new Set()).get(g.font)!).add(g.letter);
    });
    return new Set(second.filter(id => letters.get(this.seen[id].font)!.size >= 6).map(id => String.fromCharCode(id + 1)));
  }
}

/** extra space, in em, beyond the run's own letter-spacing that parts two words */
const WORD_GAP = 0.17;
/** median letter-spacing, in em, from which a run counts as letter-spaced */
const TRACKED = 0.06;

const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const plain = (c: string) => (/[\uFB00-\uFB4F]/.test(c) ? c.normalize('NFKC') : c);

export function glyphStream(fns: ArrayLike<number>, args: ArrayLike<unknown>, ops: Record<string, number>, forms = new GlyphForms()): GlyphStream {
  let text = '', drawn = '', font = '';
  const brk: (boolean | null)[] = [], tracked: boolean[] = [];
  let size = 1, spacing = 0;
  const stack: [number, number][] = [];
  let moved = true, spaced = false;
  const moves = new Set([ops.beginText, ops.setTextMatrix, ops.moveText, ops.setLeadingMoveText, ops.nextLine, ops.paintFormXObjectBegin]);
  for (let i = 0; i < fns.length; i++) {
    const fn = fns[i], a = args[i] as unknown[];
    if (fn === ops.save) stack.push([size, spacing]);
    else if (fn === ops.restore) [size, spacing] = stack.pop() ?? [size, spacing];
    else if (fn === ops.setFont) { font = String(a[0]); size = Math.abs(Number(a[1])) || 1; }
    else if (fn === ops.setCharSpacing) spacing = Number(a[0]) || 0;
    else if (moves.has(fn)) moved = true;
    else if (fn === ops.showText) {
      const run: { c: string; space: boolean; extra: number; code?: number }[] = [];
      let extra = 0;
      for (const g of a[0] as (Glyph | number | null)[]) {
        if (typeof g === 'number') { extra -= g / 1000; continue; }
        if (!g?.unicode) continue;
        const space = !!g.isSpace || !g.unicode.trim();
        run.push({ c: space ? '' : plain(g.unicode), space, extra, code: g.originalCharCode });
        extra = 0;
      }
      const usual = median(run.slice(1).map(r => r.extra));
      const wide = usual + spacing / size >= TRACKED;
      run.forEach((r, j) => {
        if (r.space) { spaced = true; return; }
        const gap = j > 0 && r.extra - usual > WORD_GAP;
        for (let k = 0; k < r.c.length; k++) {
          brk.push(k > 0 ? false : spaced || gap ? true : moved ? null : false);
          tracked.push(wide);
        }
        text += r.c;
        drawn += r.c.length === 1 ? forms.mark(font, r.c, r.code) : '\0'.repeat(r.c.length);
        spaced = false; moved = false;
      });
    }
  }
  return { text, brk, tracked, forms: drawn };
}

/** Rewrite each item's spaces from the glyph stream. An item whose characters are not found there
 *  (right-to-left text, say) is left exactly as pdf.js gave it. */
export function respace<T extends TextItem>(items: readonly T[], glyphs: GlyphStream): T[] {
  let cursor = 0;
  return items.map(it => {
    const solid = it.str.replace(/\s+/g, '');
    if (!solid) return it;
    let at = glyphs.text.indexOf(solid, cursor);
    if (at < 0) at = glyphs.text.indexOf(solid);
    if (at < 0) return it;
    cursor = at + solid.length;
    let out = '', drawn = '', k = 0, had = false;
    for (const c of it.str) {
      if (/\s/.test(c)) { had = true; continue; }
      const b = glyphs.brk[at + k];
      if (k > 0 && (b === true || (b === null && had))) { out += ' '; drawn += '\0'; }
      out += c; drawn += glyphs.forms.slice(at + k, at + k + c.length); k += c.length; had = false;
    }
    if (/^\s/.test(it.str)) { out = ' ' + out; drawn = '\0' + drawn; }
    if (/\s$/.test(it.str)) { out += ' '; drawn += '\0'; }
    let wide = 0;
    for (let j = 0; j < solid.length; j++) if (glyphs.tracked[at + j]) wide++;
    return { ...it, str: out, forms: drawn, tracked: wide * 2 > solid.length };
  });
}

/* ---- lines ----------------------------------------------------------------- */

/** a gap this many em wide parts two segments of one line */
const SEGMENT_GAP = 1.9;

export function itemsToLines(items: readonly TextItem[]): Line[] {
  const lines: Line[] = [];
  let parts: TextItem[] = [];
  let y = 0, size = 0, x1 = 0, eol = false;
  const flush = () => {
    const line = buildLine(parts);
    if (line) lines.push(line);
    parts = []; size = 0; eol = false;
  };
  for (const it of items) {
    if (!it.str.trim()) {
      if (parts.length) { if (it.str) parts.push(it); if (it.hasEOL) eol = true; }
      continue;
    }
    const h = it.height || Math.abs(it.transform[3]) || 10;
    const x = it.transform[4], iy = it.transform[5];
    if (parts.length && (eol || Math.abs(iy - y) > Math.max(1.5, Math.max(size, h) * 0.45) || x < x1 - Math.max(size, h) * 3)) flush();
    if (!parts.length || h > size) { size = h; y = iy; }
    parts.push(it);
    x1 = x + (it.width ?? 0);
    if (it.hasEOL) eol = true;
  }
  flush();
  return lines;
}

function buildLine(parts: TextItem[]): Line | null {
  const printed = parts.filter(p => p.str.trim());
  if (!printed.length) return null;
  const tall = (p: TextItem) => p.height || Math.abs(p.transform[3]) || 10;
  const weight = new Map<number, number>();
  let tracked = 0, chars = 0;
  for (const p of printed) {
    const h = tall(p), n = p.str.trim().length;
    weight.set(h, (weight.get(h) ?? 0) + n);
    chars += n;
    if (p.tracked) tracked += n;
  }
  const size = [...weight].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  const base = printed.find(p => tall(p) === size)!.transform[5];

  let num: string | undefined;
  const first = printed[0];
  let rest = parts.slice(parts.indexOf(first));
  if (printed.length > 1 && /^\d{1,3}$/.test(first.str.trim()) && tall(first) < size * 0.8 && first.transform[5] > base + 1) {
    num = first.str.trim();
    rest = rest.slice(1);
  }

  const segs: Segment[] = [];
  let seg: Segment | null = null;
  let space = false;
  for (const p of rest) {
    if (!p.str.trim()) { space = true; continue; }
    const x = p.transform[4], w = p.width ?? 0;
    const lead = /^\s/.test(p.str);
    const t = p.str.replace(/\s+/g, ' ').trim();
    if (seg && x - seg.x1 > size * SEGMENT_GAP) seg = null;
    if (!seg) segs.push((seg = { x0: x, x1: x + w, text: '', spans: [], forms: '' }));
    else if (space || lead || x - seg.x1 > size * 0.15) { seg.text += ' '; seg.forms += '\0'; }
    const start = seg.text.length;
    seg.text += t;
    // item text and its marks are trimmed alike
    const from = p.str.length - p.str.trimStart().length;
    seg.forms += (p.forms ?? '').slice(from, from + t.length).padEnd(t.length, '\0');
    if (p.style) {
      const last = seg.spans[seg.spans.length - 1];
      if (last && last[2] === p.style && start - last[1] <= 1) last[1] = seg.text.length;
      else seg.spans.push([start, seg.text.length, p.style]);
    }
    seg.x1 = Math.max(seg.x1, x + w);
    space = /\s$/.test(p.str);
  }
  if (!segs.length) return null;
  return {
    x0: segs[0].x0, x1: segs[segs.length - 1].x1, y: base, size, segs,
    tracked: tracked * 2 > chars,
    artifact: printed.every(p => p.artifact),
    ...(num ? { num } : {}),
  };
}
