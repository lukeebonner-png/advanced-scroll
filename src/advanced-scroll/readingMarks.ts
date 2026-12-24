/** Cached positions of the printed page rules and section tops, measured when the book changes
 *  size — not on every scroll frame. A swipe then reads only the scroll offset, so the thumb can
 *  follow the text without a layout of every page rule, which is what was stalling the glide. */
import { bookScrollEl, pageScrollY } from './pageScroll';

/** How far below the app bar a page rule may sit and still count as the page being read. */
export const PAGE_NOW_REACH = 72;

export interface PageMark { id: string; page: string; top: number }
export interface SectionMark { id: string; top: number }
/** A place along the bar the book can be measured against: a printed page rule, the top of a section
 *  (`start`), or the foot of a section that has fully painted (`end`). Some sections print their first
 *  or last page or two without a rule (Holy Matrimony's first pages, the Occasional Prayers' last, the
 *  Daily Office Lectionary's, the last preface at the very end of the book), and the top and foot of the
 *  section are where the bar's pages of it begin and end. */
export interface SpineMark extends PageMark { start?: true; end?: true }

let pages: PageMark[] = [];
let sections: SectionMark[] = [];
let spine: SpineMark[] = [];
/** Added to the scroll offset to get the reading line in the same coordinates as `top`. */
let lineOffset = PAGE_NOW_REACH;
const markListeners = new Set<() => void>();

/** Fires after the cached marks change (a section landed or more of one painted), so a held thumb can
 *  aim the book again from the new rules before the next frame. */
export function onReadingMarks(fn: () => void): () => void {
  markListeners.add(fn);
  return () => { markListeners.delete(fn); };
}

export function readingPages(): readonly PageMark[] { return pages; }
/** The page rules together with the foot of each fully painted section, in order down the book. This is
 *  what the scroll bar maps against; `readingPages` stays the rules alone, for naming the page. */
export function readingSpine(): readonly SpineMark[] { return spine; }
export function readingSections(): readonly SectionMark[] { return sections; }
export function readingLine(scrollY: number): number { return scrollY + lineOffset; }

/** Remeasure. Call when the book’s content or the header changes size, never from a scroll handler. */
export function refreshReadingMarks(doc: Document = document): void {
  const host = bookScrollEl(doc) ?? doc.documentElement;
  const scroll = bookScrollEl(doc) ? host.scrollTop : pageScrollY(doc.defaultView ?? window);
  const hostTop = host.getBoundingClientRect().top;
  const bar = doc.querySelector<HTMLElement>('.appbar');
  lineOffset = (bar ? bar.getBoundingClientRect().bottom : 0) - hostTop + PAGE_NOW_REACH;
  const at = (el: HTMLElement) => el.getBoundingClientRect().top - hostTop + scroll;
  const nextPages: PageMark[] = [];
  for (const el of host.querySelectorAll<HTMLElement>('.pg[data-page]')) {
    if (el.offsetParent === null || el.closest('.fold.is-closed')) continue;
    const sec = el.closest('section.book[id^="sec-"]');
    const page = el.dataset.page;
    if (!sec || !page) continue;
    nextPages.push({ id: sec.id.slice(4), page, top: at(el) });
  }
  nextPages.sort((a, b) => a.top - b.top);
  const nextSections: SectionMark[] = [];
  for (const el of host.querySelectorAll<HTMLElement>('section.book[id^="sec-"]')) {
    if (el.closest('.fold.is-closed')) continue;
    nextSections.push({ id: el.id.slice(4), top: at(el) });
  }
  nextSections.sort((a, b) => a.top - b.top);
  const nextSpine: SpineMark[] = nextPages.slice();
  for (const el of host.querySelectorAll<HTMLElement>('section.book[id^="sec-"]')) {
    if (el.closest('.fold.is-closed')) continue;
    nextSpine.push({ id: el.id.slice(4), page: '', top: at(el), start: true });
    // The foot counts only for a section that has all of its text: one still painting in slices, or not yet loaded, ends
    // where its painted part ends, not where the book's page does.
    if (el.querySelector('[data-stream-tail]') || el.querySelector(':scope > p.app')) continue;
    nextSpine.push({ id: el.id.slice(4), page: '', top: el.getBoundingClientRect().bottom - hostTop + scroll, end: true });
  }
  const rank = (m: SpineMark) => (m.start ? -1 : m.end ? 1 : 0);
  nextSpine.sort((a, b) => a.top - b.top || rank(a) - rank(b));
  pages = nextPages;
  sections = nextSections;
  spine = nextSpine;
  for (const fn of markListeners) fn();
}
