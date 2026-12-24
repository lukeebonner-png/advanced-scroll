/** Where The Whole Book scrolls.
 *
 *  iPhone Safari draws its scroll indicator on the viewport, and neither
 *  scrollbar-width nor ::-webkit-scrollbar hides that indicator. The Whole Book
 *  therefore locks the viewport and scrolls #book-scroll, whose bar CSS can hide.
 *  Every other page leaves this unset and keeps scrolling the window. */

export const BOOK_SCROLL_ID = 'book-scroll';

export function bookScrollEl(doc?: Document | null): HTMLElement | null {
  const d = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!d?.documentElement?.classList?.contains('book-bar-hidden')) return null;
  return d.getElementById(BOOK_SCROLL_ID);
}

export function pageScrollY(win: Window = window): number {
  const el = bookScrollEl(win.document);
  return el ? el.scrollTop : win.scrollY;
}

export function pageScrollTo(top: number, behavior: ScrollBehavior = 'auto', win: Window = window) {
  const el = bookScrollEl(win.document);
  if (el) el.scrollTo({ top, behavior });
  else win.scrollTo({ top, behavior });
}

/** Document-style Y of a viewport Y: window scroll, or the book frame's scroll. */
export function pageScrollTopFor(viewportTop: number, win: Window = window): number {
  const el = bookScrollEl(win.document);
  if (!el) return viewportTop + win.scrollY;
  return viewportTop - el.getBoundingClientRect().top + el.scrollTop;
}
