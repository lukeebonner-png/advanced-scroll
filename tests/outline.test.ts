// @vitest-environment jsdom
/** Outline hygiene in the upload parsers, and how the edge map is divided. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRail } from '../src/advanced-scroll/pageRail';
import type { DocumentManifest, ScrollEntry, SubsectionEntry } from '../src/engine/schema';
import { buildModel, mapLines } from '../src/lib/adapter';
import { parseHtml } from '../src/parsers/html';
import { parseMarkdown } from '../src/parsers/markdown';
import { parseText } from '../src/parsers/txt';

const headings = (raw: ReturnType<typeof parseText>) => raw.sections.flatMap(s => (s.heading ? [s.heading] : []));
const inner = (raw: ReturnType<typeof parseText>, quiet: boolean) => raw.sections.flatMap(s => s.blocks.filter(b => b.k === 'h' && !!b.q === quiet).map(b => b.x));
const words = 'The quick brown fox jumps over the lazy dog and runs on. '.repeat(30);

describe('outline hygiene', () => {
  it('leaves Gutenberg’s wrapper out of a text file and keeps its title', () => {
    const raw = parseText(`Title: A Book\n\n*** START OF THE PROJECT GUTENBERG EBOOK A BOOK ***\n\nCHAPTER 1\n\n${words}\n\nCHAPTER 2\n\n${words}\n\n*** END OF THE PROJECT GUTENBERG EBOOK A BOOK ***\n\nTHE FULL PROJECT GUTENBERG LICENSE\n\n${words}`, 'x');
    expect(raw.title).toBe('A Book');
    expect(headings(raw)).toEqual(['CHAPTER 1', 'CHAPTER 2']);
    expect(JSON.stringify(raw.sections)).not.toMatch(/GUTENBERG/);
  });

  it('shows note headings without listing them', () => {
    const raw = parseHtml(`<h3>§1. Tax</h3><p>${words}</p><h4 class="note-head">Amendments</h4><p>${words}</p><h3>§2. Terms</h3><p>${words}</p>`, 'x');
    expect(headings(raw)).toEqual(['§1. Tax', '§2. Terms']);
    expect(inner(raw, true)).toEqual(['Amendments']);
  });

  it('drops a byline and a repeated title from the outline', () => {
    const raw = parseHtml(`<h1>A Book</h1><h2>By Somebody</h2><h2>Extracts. (Supplied by a clerk).</h2><p>One line.</p><h3>Extracts.</h3><p>${words}</p><h2>Chapter 1</h2><p>${words}</p>`, 'x');
    expect(headings(raw)).toEqual(['A Book', 'Extracts. (Supplied by a clerk).', 'Chapter 1']);
    expect(inner(raw, true)).toEqual(['By Somebody', 'Extracts.']);
  });

  it('finds lettered subsections in plain text, not clause numerals', () => {
    const raw = parseText(`SECTION 1. TAX\n\n(a) General rule\n\n${words}\n\n(b) Exception.—This applies.\n\n(i) a clause that is not a heading\n\n(i) Amounts\n\n${words}`, 'x');
    expect(inner(raw, false)).toEqual(['(a) General rule', '(b) Exception']);
  });

  it('leaves a lone bracketed letter as text', () => {
    expect(inner(parseText(`SECTION 1. TAX\n\n(a) General rule\n\n${words}`, 'x'), false)).toEqual([]);
  });

  it('removes site-generator tags from Markdown but not from code', () => {
    const raw = parseMarkdown('# A\n\n{{< note >}}Text.{{< /note >}}\n\n## {{% heading "whatsnext" %}}\n\n```\n{{< keep >}}\n```\n', 'x');
    const all = JSON.stringify(raw.sections);
    expect(headings(raw)).toContain('What’s next');
    expect(all).not.toContain('< note');
    expect(all).toContain('< keep');
  });
});

const read = <T>(path: string) => JSON.parse(readFileSync(`public/previews/${path}`, 'utf8')) as T;
const map = (id: string, narrow: boolean, lines: number) => {
  const m = read<DocumentManifest>(`${id}/manifest.json`);
  return buildRail(buildModel(read<ScrollEntry[]>(`${id}/scroll-map.json`), read<SubsectionEntry[]>(`${id}/subsection-index.json`), m.pageCount, m.title, narrow, lines).units).parts;
};
const phone = mapLines(844);

describe('edge map divisions', () => {
  for (const narrow of [true, false]) it(`names Title 26 CFR’s 22 volumes one each (narrow=${narrow})`, () => {
    const parts = map('cfr-title-26', narrow, narrow ? phone : mapLines(800));
    expect(parts.map(p => p.name)).toEqual(Array.from({ length: 22 }, (_, i) => `Volume ${i + 1}`));
    expect(parts.at(-1)!.last).toBe('18280');
  });
  it('still holds 22 volumes on a short phone', () => {
    expect(map('cfr-title-26', true, mapLines(667))).toHaveLength(22);
    expect(map('cfr-title-26', true, mapLines(560))).toHaveLength(22);
  });
  it('merges the Bible’s books into ranges', () => {
    const parts = map('kjv', true, phone);
    expect(parts.length).toBeLessThanOrEqual(14);
    expect(parts[0].name).toBe('Genesis – Exodus');
  });
  it('cuts a subtitle that holds most of the code', () => {
    const names = map('usc-title-26', true, phone).map(p => p.name);
    expect(names.filter(n => n.startsWith('Subch.')).length).toBeGreaterThan(4);
    expect(names).toContain('Subtitle K');
    expect(names.length).toBeLessThanOrEqual(phone);
  });
  it('divides a book without groups by its chapters', () => {
    const names = map('moby-dick', true, phone).map(p => p.name);
    expect(names[0]).toMatch(/^front matter$/i);
    expect(names[1]).toMatch(/^Ch\. 1–\d+$/);
    expect(names.at(-1)).toMatch(/Epilogue$/);
    expect(names.length).toBeLessThanOrEqual(15);
  });
});
