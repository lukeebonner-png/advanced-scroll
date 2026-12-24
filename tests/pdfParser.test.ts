import { describe, expect, it } from 'vitest';
import { assemble } from '../src/engine/assemble';
import { layoutPdf, stripRunning, type PdfInfo, type PdfPage } from '../src/parsers/pdfLayout';
import { GlyphForms, glyphStream, itemsToLines, respace, type TextItem } from '../src/parsers/pdfText';

/* All text and geometry here is invented. */

const OPS = { save: 1, restore: 2, setFont: 3, setCharSpacing: 4, beginText: 5, setTextMatrix: 6, moveText: 7, setLeadingMoveText: 8, nextLine: 9, paintFormXObjectBegin: 10, showText: 11 };
/** a show-text run: a number is a shift in thousandths of an em, as PDF writes it */
const glyphs = (s: string, track = 0, code = (c: string) => c.codePointAt(0)!) =>
  [...s].flatMap((c, i) => [...(i && track ? [-track] : []), { unicode: c, isSpace: c === ' ', originalCharCode: code(c) }]);
const show = (...runs: unknown[][]) => {
  const fns = [OPS.setFont], args: unknown[] = [['f1', 1]];
  for (const r of runs) { fns.push(OPS.setTextMatrix, OPS.showText); args.push(null, [r]); }
  return glyphStream(fns, args, OPS);
};
const item = (str: string, x: number, y: number, size = 10, extra: Partial<TextItem> = {}): TextItem =>
  ({ str, transform: [size, 0, 0, size, x, y], height: size, width: str.length * size * 0.45, hasEOL: true, ...extra });

describe('pdf word breaks', () => {
  it('rejoins letter-spaced words and keeps the real spaces', () => {
    const [a] = respace([item('g a r d e n n o t e s', 0, 0)], show(glyphs('garden notes', 140)));
    expect(a.str).toBe('garden notes');
    expect(a.tracked).toBe(true);
  });
  it('finds words parted only by a gap, and leaves kerning alone', () => {
    const run = [...glyphs('red'), -330, ...glyphs('kite'), 40, ...glyphs('s')];
    expect(respace([item('re d kites', 0, 0)], show(run))[0].str).toBe('red kites');
  });
  it('leaves text it cannot find as it was', () => {
    expect(respace([item('other words', 0, 0)], show(glyphs('nothing')))[0].str).toBe('other words');
  });
  it('tells small capitals by a second drawing of the letters', () => {
    const forms = new GlyphForms();
    const run = (code: (c: string) => number) => glyphStream([OPS.setFont, OPS.showText], [['f1', 1], [glyphs('abcdefg', 0, code)]], OPS, forms);
    const small = (run(c => c.codePointAt(0)!), run(c => c.charCodeAt(0) - 80));
    expect([...small.forms].every(m => forms.smallCaps().has(m))).toBe(true);
    expect([...run(c => c.codePointAt(0)!).forms].some(m => forms.smallCaps().has(m))).toBe(false);
  });
  it('puts a space between runs that stand apart on one line', () => {
    const [line] = itemsToLines([item('48', 0, 700, 10, { hasEOL: false }), item('orchard', 14, 700)]);
    expect(line.segs.map(s => s.text)).toEqual(['48 orchard']);
  });
});

const body = 'the quick river carried every small boat past the old stone mill before noon';
const page = (n: number, lines: TextItem[]): PdfPage => ({ width: 400, height: 600, lines: itemsToLines([item('Field Manual', 40, 570, 8), ...lines, item(String(n), 200, 30, 8)]) });
const prose = (from: number, count = 6) => Array.from({ length: count }, (_, i) => item(body, 40, from - i * 12));
const info: PdfInfo = { fallbackTitle: 'field_manual-final', labels: null, bookmarks: [] };

describe('pdf layout', () => {
  const chapters = [1, 2, 3, 4].map(n => page(n, [item(`Chapter ${n}`, 150, 530, 18), item('Keeping The Pump Dry', 140, 500, 11, { style: 2 }), ...prose(470)]));

  it('drops running heads and folios but keeps numbered chapter headings', () => {
    const { pages } = stripRunning(chapters, null, 10);
    const text = pages.map(p => p.lines.map(l => l.segs[0].text).join(' | '));
    expect(text.join()).not.toContain('Field Manual');
    expect(text.every((t, i) => t.startsWith(`Chapter ${i + 1}`))).toBe(true);
    expect(pages[0].lines.some(l => l.segs[0].text === '1')).toBe(false);
  });

  it('prints running heads and folios where they stood, out of the outline', () => {
    const src = assemble(layoutPdf(chapters, info));
    const doc = layoutPdf(chapters, info);
    for (const [i, s] of doc.sections.entries()) {
      expect(s.blocks[0]).toMatchObject({ x: 'Field Manual', f: 1 });
      expect(s.blocks[s.blocks.length - 1]).toMatchObject({ x: String(i + 1), f: 1 });
    }
    expect(src.subsectionIndex.map(e => e.label)).not.toContain('Field Manual');
    expect(src.scrollMap.map(e => e.label)).not.toContain('Field Manual');
  });

  it('keeps a note repeated on a few pages above the folio', () => {
    const noted = Array.from({ length: 30 }, (_, i) => page(i + 1, [...prose(500), ...(i < 3 ? [item('See the appendix.', 40, 55, 8)] : [])]));
    expect(stripRunning(noted, null, 10).pages[1].lines.some(l => l.segs[0].text === 'See the appendix.')).toBe(true);
  });

  it('makes headings from type, not from long capital sentences, and reflows paragraphs', () => {
    const shout = 'NOBODY MAY OPEN THE VALVE UNTIL THE WARDEN HAS SIGNED THE SHEET AND LEFT';
    const doc = layoutPdf([...chapters, page(5, [...prose(530), item(shout, 40, 420)])], info);
    const src = assemble(doc);
    const labels = src.subsectionIndex.map(e => e.label);
    expect(labels).toContain('Chapter 1');
    expect(labels).toContain('Keeping The Pump Dry');
    expect(labels.some(l => l.startsWith('NOBODY') || l.startsWith('the quick'))).toBe(false);
    expect(doc.sections[0].heading).toBe('Chapter 1');
    expect(doc.sections[0].blocks.filter(b => b.k === 'p' && !b.f).map(b => b.x)).toEqual([Array(6).fill(body).join(' ')]);
    expect(doc.title).toBe('field manual final');
  });

  it('keeps short lines apart and joins a hyphenated word', () => {
    const doc = layoutPdf([{ width: 400, height: 600, lines: itemsToLines([item(body, 40, 500), item(`${body} water-`, 40, 488), item('fall.', 40, 476), item('Oats,', 40, 440), item('Barley.', 40, 428)]) }], info);
    const x = doc.sections[0].blocks.map(b => b.x);
    expect(x[0].endsWith('waterfall.')).toBe(true);
    expect(x.slice(1)).toEqual(['Oats,', 'Barley.']);
  });

  const contents = page(1, ['Orchard', 'Meadow', 'Hedgerow', 'Millpond', 'Barnyard'].flatMap((t, i) =>
    [item(t, 40, 500 - i * 14, 10, { hasEOL: false }), item(String(i + 2), 350, 500 - i * 14)]));
  const places = ['Orchard', 'Meadow', 'Hedgerow', 'Millpond', 'Barnyard'].map((t, i) => page(i + 2, [item(t, 160, 530, 16), ...prose(500)]));

  it('takes its sections from a printed table of contents', () => {
    const doc = layoutPdf([contents, ...places], info);
    expect(doc.sections.map(s => s.heading)).toEqual([undefined, 'Orchard', 'Meadow', 'Hedgerow', 'Millpond', 'Barnyard']);
    expect(assemble(doc).subsectionIndex.map(e => e.label)).toEqual(['Orchard', 'Meadow', 'Hedgerow', 'Millpond', 'Barnyard']);
  });

  it('puts bookmarks first', () => {
    const bookmarks = [{ page: 2, label: 'Second place', level: 2 as const, group: 'Part One' }, { page: 3, label: 'Third place', level: 2 as const, group: 'Part One' }];
    const doc = layoutPdf([contents, ...places], { ...info, bookmarks });
    expect(doc.sections.map(s => s.heading).slice(2, 4)).toEqual(['Second place', 'Third place']);
    expect(doc.sections[3].group).toBe('Part One');
  });
});
