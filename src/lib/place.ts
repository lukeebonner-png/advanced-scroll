/** Where this tab last was in each document, so returning to it lands on the same page. */
const KEY = 'advanced-scroll:place:';
export function savedPage(docId: string): number {
  try { return Math.max(1, Number(sessionStorage.getItem(KEY + docId)) || 1); } catch { return 1; }
}
export function savePage(docId: string, page: number) {
  try { sessionStorage.setItem(KEY + docId, String(page)); } catch { /* private mode */ }
}
export function clearPage(docId: string) {
  try { sessionStorage.removeItem(KEY + docId); } catch { /* private mode */ }
}
