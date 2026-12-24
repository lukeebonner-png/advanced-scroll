/** The Advanced Scroll document schema (version 1), shared by the build-time parser
 *  (scripts/parse_docs.py), the browser parsers (src/parsers) and the reader.
 *
 *  One coordinate runs through everything: a position measured in pages, from 0 to pageCount.
 *  `ratio * pageCount` is that position; `pageIndex` is its whole part. */

export const SCHEMA_VERSION = 1 as const;

/** p paragraph, h sub-heading, v verse, li list item, row table row, noteh note heading,
 *  note note paragraph, pre preformatted. */
export type BlockKind = 'p' | 'h' | 'v' | 'li' | 'row' | 'noteh' | 'note' | 'pre';
export const BLOCK_KINDS: readonly BlockKind[] = ['p', 'h', 'v', 'li', 'row', 'noteh', 'note', 'pre'];

export interface Block {
  k: BlockKind;
  /** plain text; never HTML */
  x: string;
  /** verse number */
  n?: string;
  /** indent depth */
  i?: number;
}

/** 0 a top division, 1 a chapter or part, 2 a section, 3 a subsection. */
export type Level = 0 | 1 | 2 | 3;

export interface Section {
  id: string;
  /** Empty for untitled or continued stretches. */
  heading: string;
  level: Level;
  blocks: Block[];
}

export interface Chunk { id: string; sections: Section[] }

export interface ChunkInfo { id: string; path: string; firstSection: number; sectionCount: number }

export interface DocumentManifest {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  title: string;
  author?: string;
  source: string;
  sourceUrl?: string;
  license: string;
  pageCount: number;
  wordCount: number;
  sectionCount: number;
  entryCount: number;
  /** How the page numbers were decided, in words. */
  pageLabeling: string;
  /** Printed page labels by page index, when the source has its own (PDF). */
  pageLabels?: string[];
  chunks: ChunkInfo[];
}

/** One section on the scroll map, in document order. */
export interface ScrollEntry {
  id: string;
  heading: string;
  label: string;
  pageLabel: string;
  pageIndex: number;
  /** where the section starts, as a fraction of the whole document */
  scrollRatio: number;
  /** about how many elements painting it costs */
  renderCost: number;
  chunkId: string;
  level: Level;
  /** the top division it belongs to, named on the scroll bar's map */
  group?: string;
}

/** One line in the magnifier: text and a page number. */
export interface SubsectionEntry {
  id: string;
  label: string;
  pageLabel: string;
  pageIndex: number;
  ratio: number;
  level: Level;
  /** the heading this excerpt sits under */
  heading?: string;
}

export interface NativeDocument {
  manifest: DocumentManifest;
  scrollMap: ScrollEntry[];
  subsectionIndex: SubsectionEntry[];
  sections: Section[];
}

/** What the reader reads from: a fetched preview or a document parsed in this tab. */
export interface DocumentSource {
  manifest: DocumentManifest;
  scrollMap: ScrollEntry[];
  subsectionIndex: SubsectionEntry[];
  loadChunk(chunkId: string): Promise<Chunk>;
}

export function pageLabelAt(m: Pick<DocumentManifest, 'pageLabels'>, pageIndex: number): string {
  return m.pageLabels?.[pageIndex] ?? String(pageIndex + 1);
}
