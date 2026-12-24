/** A long contents list as its own advanced scroll: the same shared engine (PageDisplay: handle,
 *  edge map and magnifier) the reader uses, working on the contents list instead of the document.
 *
 *  The engine scrolls #book-scroll, so while this is open the reader's frame gives that id up (see
 *  Reader) and the list's scrolling frame takes it. Each listed heading is one virtual page, marked
 *  with a .pg rule inside its group's section.book, which is how the engine measures places. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BOOK_SCROLL_ID, PageDisplay, gateForSensitivity, pageScrollTo, pageScrollTopFor, refreshReadingMarks, useReadingFeed,
  type JumpOpts, type ScrubTarget,
} from '../advanced-scroll';
import type { SubsectionEntry } from '../engine/schema';
import { buildTocScroll } from '../lib/tocScroll';
import { useSettings } from '../lib/settings';

export function TocAdvanced({ headings, here, pageCount, query, setQuery, onPick, onClose }: {
  headings: SubsectionEntry[]; here: number; pageCount: number; query: string; setQuery(q: string): void; onPick(pos: number): void; onClose(): void;
}) {
  const settings = useSettings();
  const q = query.trim().toLowerCase();
  const list = useMemo(() => (q ? headings.filter(e => e.label.toLowerCase().includes(q)) : headings), [headings, q]);
  const model = useMemo(() => buildTocScroll(list), [list]);
  const host = useRef<HTMLDivElement>(null);
  const feed = useReadingFeed(`${list.length}-${settings.textSize}`);

  // Take the scrolling-frame id from the reader while this list is open, and give it back after.
  useLayoutEffect(() => {
    const mine = host.current!;
    const others = [...document.querySelectorAll<HTMLElement>(`#${BOOK_SCROLL_ID}`)].filter(el => el !== mine);
    for (const el of others) { el.removeAttribute('id'); el.dataset.tocReleased = '1'; }
    mine.id = BOOK_SCROLL_ID;
    // The reader's own display unmounts in the same commit and lifts the viewport lock as it goes;
    // put it back so the engine scrolls this list. The reader's header stops being the .appbar the
    // engine measures, so the bar starts under this list's own header.
    const html = document.documentElement;
    const behind = [...document.querySelectorAll<HTMLElement>('.appbar.bookbar')].filter(el => !el.closest('.toc-advanced'));
    for (const el of behind) { el.classList.remove('appbar', 'bookbar'); el.dataset.tocBehind = '1'; }
    html.classList.add('book-bar-hidden');
    const lock = new MutationObserver(() => { if (!html.classList.contains('book-bar-hidden')) html.classList.add('book-bar-hidden'); });
    lock.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => {
      lock.disconnect();
      for (const el of behind) { el.classList.add('appbar', 'bookbar'); delete el.dataset.tocBehind; }
      mine.removeAttribute('id');
      for (const el of others) { el.id = BOOK_SCROLL_ID; delete el.dataset.tocReleased; }
    };
  }, []);

  // Open at the heading the reader is in.
  useLayoutEffect(() => {
    if (q) return;
    const row = host.current?.querySelector<HTMLElement>(`[data-toc-row="${here}"]`);
    const el = host.current;
    if (row && el) {
      const bar = el.getBoundingClientRect().top;
      el.scrollTop = Math.max(0, row.getBoundingClientRect().top - bar + el.scrollTop - el.clientHeight / 2 + row.offsetHeight / 2);
    }
    refreshReadingMarks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { refreshReadingMarks(); if (q && host.current) host.current.scrollTop = 0; }, [list, q]);

  const land = useCallback((id: string, page: number) => {
    const sec = document.getElementById(`sec-${id}`);
    if (!sec) return;
    let at: HTMLElement = sec;
    for (const m of sec.querySelectorAll<HTMLElement>('.pg[data-page]')) { if (Number(m.dataset.page) <= page) at = m; else break; }
    const bar = host.current?.getBoundingClientRect().top ?? 0;
    pageScrollTo(page <= 1 ? 0 : Math.max(0, pageScrollTopFor(at.getBoundingClientRect().top) - bar - 6));
  }, []);
  const onJump = useCallback(async ({ id, page }: ScrubTarget, _opts?: JumpOpts) => { land(id, Number(page)); return true; }, [land]);
  const formatPage = useCallback((p: string) => model.pageLabels[Number(p)] ?? p, [model]);
  const hereEntry = headings[here];

  return (
    <div className="drawer toc-advanced" role="dialog" aria-label="Contents" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="drawer-head toc-head appbar bookbar" data-fixed-height>
        <input type="search" placeholder="Filter headings" aria-label="Filter headings" value={query} onChange={e => setQuery(e.target.value)} />
        <button onClick={onClose}>Close</button>
        <span hidden data-book-part />
      </div>
      <div ref={host} className="book-scroll toc-scroll">
        <div className="wrap toc-wrap">
          {q && list.length === 0 && <p className="drawer-note">No headings match.</p>}
          {model.groups.map(g => (
            <section key={g.id} className="book toc-group" id={`sec-${g.id}`}>
              {g.rows.map(r => {
                const i = headings.indexOf(r.entry);
                const isHere = !q && r.entry === hereEntry;
                return (
                  <div key={r.page} className="toc-line" data-toc-row={i}>
                    <div className="pg" data-page={r.page}><span className="pg-n">{r.entry.pageLabel}</span></div>
                    <button className={`toc l${r.entry.level}${isHere ? ' here' : ''}`} onClick={() => onPick(r.entry.ratio * pageCount + 1e-4)}>
                      <span>{r.entry.label}</span><span className="mark-p">{r.entry.pageLabel}</span>
                    </button>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </div>
      <PageDisplay titles={model.titles} reading={feed} scrub={model.scrub} outline={model.outline} onJump={onJump}
        bar={settings.scrollbar} map={settings.scrollbar} magnify={settings.magnifier} fastAutoShow={settings.fastAutoShow}
        gateConfig={gateForSensitivity(settings.sensitivity)} idleMs={settings.fadeSec * 1000} formatPage={formatPage} fitBand />
    </div>
  );
}
