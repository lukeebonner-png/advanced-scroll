/** PDF: one section per page, so printed page numbers are kept. Bookmarks, when the file has
 *  them, name the places; a page without one is read with the plain-text rules. */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { RawDocument, RawSection } from '../engine/assemble';
import type { Level } from '../engine/schema';
import { headingLevel } from '../engine/text';
import { itemsToParagraphs, type TextItem } from './pdfText';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Outline = Awaited<ReturnType<pdfjs.PDFDocumentProxy['getOutline']>>;

export async function parsePdf(data: ArrayBuffer, fallbackTitle: string, onProgress?: (done: number, total: number) => void): Promise<RawDocument> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  try {
    const pdf = await task.promise;
    const marks = new Map<number, { label: string; level: Level }[]>();
    const walk = async (nodes: Outline | null | undefined, depth: number) => {
      for (const n of nodes ?? []) {
        try {
          const dest = typeof n.dest === 'string' ? await pdf.getDestination(n.dest) : n.dest;
          const ref = dest?.[0];
          if (ref != null) {
            const page = typeof ref === 'number' ? ref : await pdf.getPageIndex(ref);
            const list = marks.get(page) ?? [];
            list.push({ label: n.title.replace(/\s+/g, ' ').trim(), level: Math.min(3, depth + 1) as Level });
            marks.set(page, list);
          }
        } catch { /* a bookmark pointing nowhere is skipped */ }
        await walk(n.items as Outline, depth + 1);
      }
    };
    await walk(await pdf.getOutline(), 0);
    const hasOutline = marks.size > 0;
    const labels = await pdf.getPageLabels();
    const sections: RawSection[] = [];
    let chars = 0;
    for (let i = 0; i < pdf.numPages; i++) {
      const page = await pdf.getPage(i + 1);
      const content = await page.getTextContent();
      const paras = itemsToParagraphs(content.items.filter(x => 'str' in x) as TextItem[]);
      page.cleanup();
      chars += paras.join('').length;
      const here = marks.get(i);
      const blocks = paras.map(x => ({ k: !hasOutline && headingLevel(x) !== null && x.length < 80 && !/^\d+$/.test(x) ? 'h' as const : 'p' as const, x }));
      sections.push({ pos: i, heading: here?.[0].label, level: here?.[0].level ?? 2, marks: here?.slice(1), blocks: blocks.length ? blocks : [{ k: 'p', x: '' }] });
      onProgress?.(i + 1, pdf.numPages);
    }
    if (!chars) throw new Error('This PDF has no text layer (scanned or image-only). OCR is not part of v1.');
    const meta = await pdf.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as { Title?: string; Author?: string };
    return {
      title: info.Title?.trim() || fallbackTitle, author: info.Author?.trim() || undefined,
      source: 'PDF file', sections, pageCount: pdf.numPages,
      pageLabels: labels ?? undefined,
      pageLabeling: labels ? 'The PDF’s own page labels' : 'PDF page numbers',
    };
  } finally {
    await task.destroy();
  }
}
