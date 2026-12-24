'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { placeAtLine } from './pageDisplay';
import { BOOK_SCROLL_ID, pageScrollY } from './pageScroll';
import { PAGE_NOW_REACH, readingLine, readingPages, readingSections, refreshReadingMarks } from './readingMarks';

export { PAGE_NOW_REACH };

export interface PageMarkAt { page?: string; top: number; visible: boolean }

/** The printed page at the top of the screen: the last visible page rule at or above `line`
 *  (the first rule's page before any has been reached). */
export function pageAtTop(marks: PageMarkAt[], line: number): string | null {
  let cur: string | null = marks.find(m => m.visible)?.page ?? null;
  for (const m of marks) {
    if (!m.visible) continue;
    if (m.top < line) cur = m.page ?? cur;
    else break;
  }
  return cur;
}

/** Where the reader is, for the app bar and for the Whole Book's page display: the printed page at
 *  the top of the screen and, when sections are on the page, the contents entry it falls in. */
export interface ReadingPlace { page: string | null; section: string | null }

/** The reading place as a tiny store. Only the few things that show it subscribe (the header's page
 *  and section, the page display), so a scroll that turns a page never re-renders the book around them. */
export interface PlaceFeed { get(): ReadingPlace; subscribe(onChange: () => void): () => void }

const NOWHERE: ReadingPlace = { page: null, section: null };
const nowhere = () => NOWHERE;

function makeFeed(): PlaceFeed & { set(p: ReadingPlace): void } {
  let cur = NOWHERE;
  const subs = new Set<() => void>();
  return {
    get: () => cur,
    subscribe(onChange) { subs.add(onChange); return () => { subs.delete(onChange); }; },
    set(p) {
      if (p.page === cur.page && p.section === cur.section) return;
      cur = p;
      for (const f of subs) f();
    },
  };
}

/** Follows the reading place as the book scrolls: at most once a frame, from the cached page rules
 *  (see readingMarks), with no layout read and nothing allocated per frame. */
export function useReadingFeed(dep: unknown): PlaceFeed {
  const [feed] = useState(makeFeed);
  useEffect(() => {
    let raf = 0;
    const host = () => document.getElementById(BOOK_SCROLL_ID);
    const apply = () => {
      raf = 0;
      feed.set(placeAtLine(readingPages(), readingSections(), readingLine(pageScrollY())));
    };
    const update = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const measure = () => { refreshReadingMarks(document); apply(); };
    measure();
    const ro = new ResizeObserver(measure);
    const scrollHost = host();
    const wrap = scrollHost?.querySelector<HTMLElement>(':scope > .wrap');
    if (wrap) ro.observe(wrap);
    if (scrollHost) ro.observe(scrollHost);
    window.addEventListener('scroll', update, { passive: true });
    scrollHost?.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', update);
      scrollHost?.removeEventListener('scroll', update);
      window.removeEventListener('resize', measure);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [dep, feed]);
  return feed;
}

/** The reading place from a feed; re-renders only the component that calls it, only when it changes. */
export function usePlace(feed: PlaceFeed): ReadingPlace {
  return useSyncExternalStore(feed.subscribe, feed.get, nowhere);
}

export function useReadingPlace(dep: unknown): ReadingPlace {
  return usePlace(useReadingFeed(dep));
}

/** The printed page currently at the top of the screen. */
export function usePageNow(dep: unknown) {
  return useReadingPlace(dep).page;
}
