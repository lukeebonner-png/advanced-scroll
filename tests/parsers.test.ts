// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { assemble } from '../src/engine/assemble';
import { excerptLabel, headingLevel, openingSentence, truncate } from '../src/engine/text';
import { readSettings, DEFAULTS } from '../src/lib/settings';
import { parseHtml } from '../src/parsers/html';
import { parseNative, SchemaError, validateNative } from '../src/parsers/json';
import { parseMarkdown } from '../src/parsers/markdown';
import { itemsToParagraphs } from '../src/parsers/pdfText';
import { parseText } from '../src/parsers/txt';
import sample from '../public/sample.json';

describe('plain text', () => {
  const long = 'The longest paragraph of this stretch opens with a sentence that states its subject. Then it goes on, and on, with a good deal more to say than its neighbours do.';
  it('takes the opening sentence of the longest paragraph, with an ellipsis', () => {
    expect(excerptLabel(['Short one.', long])).toBe('The longest paragraph of this stretch opens with a sentence that states its…');
    expect(excerptLabel(['A brief opening sentence here. And more after it follows.'])).toBe('A brief opening sentence here…');
    expect(openingSentence('Mr. Madison wrote No. 10 first. Then others.')).toBe('Mr. Madison wrote No. 10 first.');
    expect(truncate('word '.repeat(40), 30).endsWith('…')).toBe(true);
  });
  it('finds headings mechanically', () => {
    expect(headingLevel('CHAPTER IV')).toBe(1);
    expect(headingLevel('2.1 Scope of the work')).toBe(3);
    expect(headingLevel('THE ARGUMENT')).toBe(1);
    expect(headingLevel('On Reading Slowly')).toBe(2);
    expect(headingLevel('this is an ordinary line of prose, continuing')).toBeNull();
  });
  it('makes virtual pages of about 350 words, each with an entry', async () => {
    const para = 'Every page of this text has its own sentence to show. ' + 'word '.repeat(100);
    const doc = assemble(parseText(Array(20).fill(para).join('\n\n'), 'plain'));
    expect(doc.manifest.pageCount).toBe(Math.ceil(doc.manifest.wordCount / 350));
    expect(new Set(doc.subsectionIndex.map(e => e.pageIndex)).size).toBe(doc.manifest.pageCount);
    expect(doc.subsectionIndex[0].label).toBe('Every page of this text has its own sentence to show…');
    expect((await doc.loadChunk('c0')).sections.length).toBe(doc.manifest.sectionCount);
  });
});

describe('structured formats', () => {
  it('reads markdown headings', () => {
    const d = parseMarkdown('# Top\n\nHello **there**.\n\n## Next\n\n- one\n\n#### Deep\n\ntext', 'x');
    expect(d.title).toBe('Top');
    expect(d.sections.map(s => [s.heading, s.level])).toEqual([['Top', 1], ['Next', 2]]);
    expect(d.sections[0].blocks[0].x).toBe('Hello there.');
    expect(d.sections[1].blocks.map(b => b.k)).toEqual(['li', 'h', 'p']);
  });
  it('reads html headings and keeps only text', () => {
    const d = parseHtml('<title>T</title><h1>One</h1><script>alert(1)</script><p>a <b>b</b></p><h2>Two</h2><table><tr><td>x</td><td>y</td></tr></table>', 'x');
    expect(d.title).toBe('T');
    expect(d.sections.map(s => s.heading)).toEqual(['One', 'Two']);
    expect(d.sections[0].blocks).toEqual([{ k: 'p', x: 'a b' }]);
    expect(d.sections[1].blocks).toEqual([{ k: 'row', x: 'x · y' }]);
  });
  it('joins pdf lines into paragraphs', () => {
    const item = (str: string, y: number) => ({ str, height: 10, transform: [1, 0, 0, 1, 0, y], hasEOL: true });
    expect(itemsToParagraphs([item('A hyphen-', 700), item('ated word.', 688), item('New paragraph.', 650)])).toEqual(['A hyphenated word.', 'New paragraph.']);
  });
});

describe('native json', () => {
  it('loads the sample', () => {
    const src = parseNative(JSON.stringify(sample));
    expect(src.manifest.title).toBe('A Short Sample');
  });
  it('explains what is wrong', () => {
    expect(() => parseNative('{')).toThrow(/Not valid JSON/);
    expect(() => validateNative({})).toThrow(SchemaError);
    const bad = structuredClone(sample) as { scrollMap: { scrollRatio: number }[] };
    bad.scrollMap[0].scrollRatio = 2;
    expect(() => validateNative(bad)).toThrow(/scrollMap\[0\].scrollRatio/);
  });
});

describe('settings', () => {
  it('keeps the two toggles independent and survives junk', () => {
    expect(readSettings('{"magnifier":false}')).toMatchObject({ magnifier: false, scrollbar: true });
    expect(readSettings('{"scrollbar":false}')).toMatchObject({ magnifier: true, scrollbar: false });
    expect(readSettings('nonsense')).toEqual(DEFAULTS);
  });
});
