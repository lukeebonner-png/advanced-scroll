/** Where this tab last was in each document, so Back to reading returns there. */
const KEY = 'advanced-scroll:place:';
export function savedPage(docId: string): number {
  if (docId === 'upload') return 1;
  try { return Math.max(1, Number(sessionStorage.getItem(KEY + docId)) || 1); } catch { return 1; }
}
export function savePage(docId: string, page: number) {
  try { sessionStorage.setItem(KEY + docId, String(page)); } catch { /* private mode */ }
}
