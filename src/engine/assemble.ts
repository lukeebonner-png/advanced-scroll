/** Turns the plain list of sections a parser found into the schema: pages, the scroll map, the
 *  subsection index and the chunks. Single pass, deterministic. */
import { tidyOutline } from './bookOutline';
import { SCHEMA_VERSION, type Block, type Chunk, type DocumentManifest, type DocumentSource, type Level, type ScrollEntry, type Section, type SubsectionEntry, pageLabelAt } from './schema';
import { titleCase } from '../advanced-scroll/titleCase';
import { countWords, excerptLabel, truncate } from './text';

export const WORDS_PER_PAGE = 350;
/** A section longer than this many pages is continued in further sections, so no one paint is long. */
const SPLIT_PAGES = 3;
const CHUNK_SECTIONS = 40;

export interface RawSection {
  heading?: string;
  level?: Level;
  group?: string;
  blocks: Block[];
  /** a fixed page position (a PDF page index); otherwise pages are counted out in words */
  pos?: number;
  /** headings known from outside the text (PDF bookmarks, an EPUB contents list) */
  marks?: { label: string; level: Level }[];
  quiet?: boolean;
}

export interface RawDocument {
  title: string;
  author?: string;
  source: string;
  license?: string;
  sections: RawSection[];
  pageCount?: number;
  pageLabels?: string[];
  pageLabeling?: string;
  /** the headings are enough: quote no sentences in the magnifier */
  noExcerpts?: boolean;
  /** quote a sentence only after this many pages without a heading or an earlier quote */
  excerptGap?: number;
  /** the family most of the text is set in, when the file says */
  fontFamily?: string;
}

/** running heads and page numbers take no share of the pages */
const bodyWords = (b: Block) => (b.f ? 0 : countWords(b.x));

function splitLong(raw: RawSection[], maxWords: number): RawSection[] {
  const out: RawSection[] = [];
  for (const s of raw) {
    let part: Block[] = [], words = 0, first = true;
    const flush = () => {
      out.push(first ? { ...s, blocks: part } : { level: s.level, group: s.group, blocks: part });
      part = []; words = 0; first = false;
    };
    for (const b of s.blocks) {
      part.push(b); words += bodyWords(b);
      if (words >= maxWords && s.pos === undefined) flush();
    }
    if (part.length || first) flush();
  }
  return out;
}

export function assemble(doc: RawDocument, id = 'upload', wordsPerPage = WORDS_PER_PAGE): DocumentSource {
  const raw = splitLong(doc.sections.filter(s => s.blocks.length || s.heading), wordsPerPage * SPLIT_PAGES);
  if (!raw.length) throw new Error('No readable text was found in this file.');
  const words = raw.map(s => s.blocks.reduce((t, b) => t + bodyWords(b), 0) + countWords(s.heading ?? ''));
  const wordCount = words.reduce((a, b) => a + b, 0);
  const fixed = raw.every(s => s.pos !== undefined);
  const pageCount = doc.pageCount ?? Math.max(1, Math.ceil(wordCount / wordsPerPage));
  const perPage = Math.max(1, wordCount / pageCount);

  const starts: number[] = [];
  let before = 0;
  for (let i = 0; i < raw.length; i++) {
    starts.push(fixed ? raw[i].pos! : Math.min(pageCount - 0.001, before / perPage));
    before += words[i];
  }

  const manifestPages = { pageLabels: doc.pageLabels };
  const sections: Section[] = [];
  const scrollMap: ScrollEntry[] = [];
  const entries: SubsectionEntry[] = [];
  const covered = new Set<number>();
  let under = '';
  const entry = (sid: string, label: string, pos: number, level: Level, heading?: string) => {
    const pageIndex = Math.floor(pos);
    covered.add(pageIndex);
    entries.push({ id: sid, label, pageIndex, pageLabel: pageLabelAt(manifestPages, pageIndex), ratio: +(pos / pageCount).toFixed(7), level, ...(heading ? { heading } : {}) });
  };

  raw.forEach((s, i) => {
    const sid = `s${i + 1}`;
    const start = starts[i], end = i + 1 < raw.length ? starts[i + 1] : pageCount;
    const level = s.level ?? 2;
    const heading = s.heading?.trim() ?? '';
    if (heading) under = heading;
    sections.push({ id: sid, heading, level, blocks: s.blocks, ...(s.quiet ? { quiet: true } : {}) });
    if (heading) entry(sid, truncate(heading, 110).replace(/…$/, heading.length > 110 ? '…' : ''), start, level);
    for (const m of s.marks ?? []) entry(sid, m.label, start, m.level);

    // where each block falls, and the paragraphs on each page
    const total = Math.max(1, words[i]);
    let seen = s.quiet ? 0 : countWords(heading);
    const byPage = new Map<number, { pos: number; text: string[] }>();
    for (const b of s.blocks) {
      const pos = start + (seen / total) * Math.max(0, end - start);
      seen += bodyWords(b);
      if (b.k === 'h' && !b.q) {
        const name = b.x.replace(/\s+/g, ' ');
        entry(sid, name.length > 110 ? truncate(name, 110) : b.c ? titleCase(name) : name, pos, b.l ?? 3);
      }
      const page = Math.floor(pos);
      let at = byPage.get(page);
      if (!at) byPage.set(page, (at = { pos, text: [] }));
      if (b.k !== 'h' && !b.f) at.text.push(b.x);
    }
    // page-level resolution: a page with no heading gets an excerpt
    for (const [page, at] of byPage) {
      if (doc.noExcerpts || covered.has(page)) continue;
      let near = false;
      for (let back = 1; back < (doc.excerptGap ?? 1) && !near; back++) near = covered.has(page - back);
      if (near) continue;
      const label = excerptLabel(at.text);
      if (label) entry(sid, label, at.pos, 3, under || undefined);
    }

    scrollMap.push({
      id: sid, heading,
      label: heading || excerptLabel(s.blocks.filter(b => !b.f).map(b => b.x)) || `Page ${Math.floor(start) + 1}`,
      pageIndex: Math.floor(start), pageLabel: pageLabelAt(manifestPages, Math.floor(start)),
      scrollRatio: +(start / pageCount).toFixed(7),
      renderCost: s.blocks.length + 1,
      chunkId: `c${Math.floor(i / CHUNK_SECTIONS)}`,
      level, ...(s.group ? { group: s.group } : {}),
    });
  });

  const chunks: Chunk[] = [];
  for (let i = 0; i < sections.length; i += CHUNK_SECTIONS) chunks.push({ id: `c${i / CHUNK_SECTIONS}`, sections: sections.slice(i, i + CHUNK_SECTIONS) });
  const subsectionIndex = tidyOutline(entries);
  const manifest: DocumentManifest = {
    schemaVersion: SCHEMA_VERSION, id, title: doc.title, ...(doc.author ? { author: doc.author } : {}),
    source: doc.source, license: doc.license ?? 'Supplied by you; not sent anywhere',
    pageCount, wordCount, sectionCount: sections.length, entryCount: subsectionIndex.length,
    pageLabeling: doc.pageLabeling ?? `Virtual pages of about ${wordsPerPage} words`,
    ...(doc.pageLabels ? { pageLabels: doc.pageLabels } : {}),
    ...(doc.fontFamily ? { fontFamily: doc.fontFamily } : {}),
    chunks: chunks.map((c, k) => ({ id: c.id, path: `chunks/${c.id}.json`, firstSection: k * CHUNK_SECTIONS, sectionCount: c.sections.length })),
  };
  return { manifest, scrollMap, subsectionIndex, loadChunk: memoryLoader(chunks) };
}

export function memoryLoader(chunks: Chunk[]): (id: string) => Promise<Chunk> {
  const map = new Map(chunks.map(c => [c.id, c]));
  return async id => {
    const c = map.get(id);
    if (!c) throw new Error(`Missing chunk ${id}`);
    return c;
  };
}
