/** The subdivisions of a document, read from its own headings: every line is something the
 *  document prints, or an excerpt of it. Running titles repeated on the next page are dropped, and a
 *  page crowded with headings keeps only its first few, so the magnifier stays at page level. */
import type { SubsectionEntry } from './schema';

export const PER_PAGE = 4;

const norm = (s: string) => s.toLowerCase().replace(/^the\s+/, '').replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

export function tidyOutline(entries: readonly SubsectionEntry[], perPage = PER_PAGE): SubsectionEntry[] {
  const sorted = entries.map((e, i) => [e, i] as const).sort((a, b) => a[0].ratio - b[0].ratio || a[1] - b[1]);
  const out: SubsectionEntry[] = [];
  let page = -1, onPage = 0;
  for (const [e] of sorted) {
    if (!e.label) continue;
    const last = out[out.length - 1];
    // a heading printed again on the next page is a running title; excerpts are always kept
    if (last && norm(last.label) === norm(e.label) && (e.pageIndex === last.pageIndex || (e.level <= 2 && e.pageIndex - last.pageIndex === 1))) continue;
    if (e.pageIndex !== page) { page = e.pageIndex; onPage = 0; }
    if (onPage >= perPage && e.level >= 2) continue;
    onPage++;
    out.push(e);
  }
  return out;
}
