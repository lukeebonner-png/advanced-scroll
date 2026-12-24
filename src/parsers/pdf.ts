/** PDF: one section per page, so printed page numbers are kept. This file only asks pdf.js for what
 *  is on each page; pdfText.ts makes lines of it and pdfLayout.ts reads the document. */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { RawDocument } from '../engine/assemble';
import type { Level } from '../engine/schema';
import { dominantFont, pdfFontName, tally, type FontTally } from '../lib/fontNames';
import { layoutPdf, type PdfMark, type PdfPage } from './pdfLayout';
import { GlyphForms, glyphStream, itemsToLines, respace, type TextItem } from './pdfText';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Outline = Awaited<ReturnType<pdfjs.PDFDocumentProxy['getOutline']>>;
type Page = Awaited<ReturnType<pdfjs.PDFDocumentProxy['getPage']>>;

async function bookmarks(pdf: pdfjs.PDFDocumentProxy): Promise<PdfMark[]> {
  const out: PdfMark[] = [];
  const walk = async (nodes: Outline | null | undefined, depth: number, group?: string) => {
    for (const n of nodes ?? []) {
      const label = n.title.replace(/\s+/g, ' ').trim();
      try {
        const dest = typeof n.dest === 'string' ? await pdf.getDestination(n.dest) : n.dest;
        const ref = dest?.[0];
        if (ref != null && label) {
          const page = typeof ref === 'number' ? ref : await pdf.getPageIndex(ref);
          out.push({ page, label, level: Math.min(3, depth + 1) as Level, group });
        }
      } catch { /* a bookmark pointing nowhere is skipped */ }
      await walk(n.items as Outline, depth + 1, depth === 0 && n.items.length ? label : group);
    }
  };
  await walk(await pdf.getOutline(), 0);
  return out.sort((a, b) => a.page - b.page);
}

/** the family of one run, from the loaded font's name and pdf.js's generic for it */
function fontOf(page: Page, name: string, generic: string | undefined): string | undefined {
  let own: string | undefined;
  try { own = (page.commonObjs.get(name) as { name?: string }).name; } catch { /* never drawn with: the generic will do */ }
  return pdfFontName(own, generic);
}

/** italic (1) and bold (2), from the font's own name */
function fontStyle(page: Page, name: string, seen: Map<string, number>): number {
  let style = seen.get(name);
  if (style === undefined) {
    style = 0;
    try {
      const font = page.commonObjs.get(name) as { name?: string; bold?: boolean; italic?: boolean; black?: boolean };
      const id = (font.name ?? '').replace(/^[A-Z]{6}\+/, '');
      if (font.italic || /italic|oblique|[-,]It$|^CMTI/i.test(id)) style |= 1;
      if (font.bold || font.black || /bold|black|heavy|semibd|demi|^CMBX/i.test(id)) style |= 2;
      seen.set(name, style);
    } catch { /* a font never drawn with keeps the plain style */ }
  }
  return style;
}

async function readPage(page: Page, fonts: Map<string, number>, forms: GlyphForms, families: FontTally): Promise<PdfPage> {
  const ops = await page.getOperatorList();
  const content = await page.getTextContent({ includeMarkedContent: true });
  const [left, bottom, right, top] = page.view;
  const items: TextItem[] = [];
  const marked: boolean[] = [];
  for (const it of content.items) {
    if (!('str' in it)) {
      if (it.type === 'endMarkedContent') marked.pop();
      else marked.push(!!marked[marked.length - 1] || (it as { tag?: string }).tag === 'Artifact');
      continue;
    }
    const t = it.transform;
    const x = t[4] - left, y = t[5] - bottom;
    // sideways text in a side margin (a stamp, a repeated notice) is page furniture
    const edge = (right - left) * 0.1;
    if (Math.abs(t[1]) > Math.abs(t[0]) && (x < edge || x > right - left - edge)) continue;
    // text parked off the page (trim marks, slugs) is not part of it
    if (x > right - left || y > top - bottom || x + it.width < 0 || y < -1) continue;
    if (!marked[marked.length - 1]) tally(families, fontOf(page, it.fontName, content.styles[it.fontName]?.fontFamily), it.str);
    items.push({ str: it.str, transform: [t[0], t[1], t[2], t[3], x, y], height: it.height, width: it.width, hasEOL: it.hasEOL, artifact: !!marked[marked.length - 1], style: fontStyle(page, it.fontName, fonts) });
  }
  return { lines: itemsToLines(respace(items, glyphStream(ops.fnArray, ops.argsArray, pdfjs.OPS, forms))), width: right - left, height: top - bottom };
}

export async function parsePdf(data: ArrayBuffer, fallbackTitle: string, onProgress?: (done: number, total: number) => void): Promise<RawDocument> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data), fontExtraProperties: true });
  try {
    const pdf = await task.promise;
    const fonts = new Map<string, number>(), forms = new GlyphForms();
    const families: FontTally = new Map();
    const pages: PdfPage[] = [];
    let lines = 0;
    for (let i = 0; i < pdf.numPages; i++) {
      const page = await pdf.getPage(i + 1);
      const read = await readPage(page, fonts, forms, families);
      page.cleanup();
      lines += read.lines.length;
      pages.push(read);
      onProgress?.(i + 1, pdf.numPages);
    }
    if (!lines) throw new Error('This PDF has no text layer (scanned or image-only). OCR is not part of v1.');
    const meta = await pdf.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as { Title?: string; Author?: string };
    const fontFamily = dominantFont(families);
    const doc = layoutPdf(pages, { fallbackTitle, title: info.Title, author: info.Author, labels: await pdf.getPageLabels(), bookmarks: await bookmarks(pdf), smallCaps: forms.smallCaps() });
    return fontFamily ? { ...doc, fontFamily } : doc;
  } finally {
    await task.destroy();
  }
}
