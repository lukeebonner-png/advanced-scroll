/** The full-screen reader. The scroll bar, map and magnifier are the shared scroll engine
 *  (src/advanced-scroll); this file gives it a page to work on: a scrolling frame holding a window of the
 *  document, extended as you near either end and moved outright for a far jump. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BOOK_SCROLL_ID, PageDisplay, pageScrollTo, pageScrollTopFor, pageScrollY, reachPlan, refreshReadingMarks,
  REPLACE_DWELL_MS, usePlace, useReadingFeed, gateForSensitivity, type JumpOpts, type PlaceFeed, type ScrubTarget,
} from '../advanced-scroll';
import { pageLabelAt, type DocumentSource, type Section } from '../engine/schema';
import { buildModel, mapLines, takeModel, unitAt } from '../lib/adapter';
import { useSettings } from '../lib/settings';
import { useDocumentFont } from './documentFont';
import { savedPage, savePage } from '../lib/place';
import { Contents } from './Contents';
import { BackIcon } from './TopBar';
import { UnitView } from './SectionView';

/** painting cost kept mounted before the far end is let go */
const KEEP_COST = 9000;
/** painting cost a jump puts on the page after the unit it lands in (and at least LAND_PAGES pages of it);
 *  the rest of the window follows as the reader nears an end */
const LAND_COST = 250;
const LAND_PAGES = 3;
const EDGE_PX = 1500;

interface Win { lo: number; hi: number }

const narrowScreen = () => window.matchMedia?.('(max-width: 719px)').matches ?? false;

function useNarrow() {
  const [narrow, set] = useState(narrowScreen);
  useEffect(() => {
    const m = window.matchMedia?.('(max-width: 719px)');
    if (!m) return;
    const on = () => set(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

function PageNow({ feed, label }: { feed: PlaceFeed; label(page: number): string }) {
  const { page } = usePlace(feed);
  return <span className="pgnow" data-testid="page-indicator">{page ? `p. ${label(Number(page))}` : ''}</span>;
}
function Title({ feed, headings, fallback }: { feed: PlaceFeed; headings: Record<string, string>; fallback: string }) {
  const { section } = usePlace(feed);
  return <h1 className="grow" data-book-part>{(section && headings[section]) || fallback}</h1>;
}

export function Reader({ source, docId, menu, onReady }: { source: DocumentSource; docId: string; menu?: (contents: () => void) => React.ReactNode; onReady?: (error?: string) => void }) {
  const { manifest, scrollMap, subsectionIndex } = source;
  const settings = useSettings();
  const narrow = useNarrow();
  useDocumentFont(manifest.fontFamily, settings.retainOriginalFont, settings.matchUiToDocFont);
  const pageCount = manifest.pageCount;
  // read again when the screen crosses the narrow line, not on every change a phone's toolbars make
  const lines = useMemo(() => mapLines(window.innerHeight), [narrow]);
  const model = useMemo(() => takeModel(scrollMap, narrow, lines) ?? buildModel(scrollMap, subsectionIndex, pageCount, manifest.title, narrow, lines), [scrollMap, subsectionIndex, pageCount, manifest.title, narrow, lines]);
  const { units, starts } = model;
  const n = units.length;
  const costs = useMemo(() => units.map(u => u.cost), [units]);
  const label = useCallback((page: number) => pageLabelAt(manifest, Math.max(0, Math.min(pageCount, page) - 1)), [manifest, pageCount]);
  const formatPage = useMemo(() => (manifest.pageLabels ? (p: string) => label(Number(p)) : undefined), [manifest.pageLabels, label]);

  const [win, setWin] = useState<Win | null>(null);
  const winRef = useRef<Win | null>(null);
  const [error, setError] = useState('');
  const [toc, setToc] = useState(false);
  /** the open contents list has taken over the advanced scroll (and the #book-scroll id) */
  const [tocAdvanced, setTocAdvanced] = useState(false);
  const onTocAdvanced = useCallback((on: boolean) => setTocAdvanced(on), []);
  const frame = useRef<HTMLDivElement>(null);
  const sections = useRef(new Map<number, Section>());
  const chunkLoads = useRef(new Map<string, Promise<void>>());
  const painted = useRef<(() => void)[]>([]);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const gen = useRef(0), busy = useRef(false);
  const feed = useReadingFeed(`${win?.lo}-${win?.hi}-${settings.scrollbar}-${settings.textSize}`);

  const loadChunk = useCallback((chunkId: string) => {
    let p = chunkLoads.current.get(chunkId);
    if (!p) {
      const info = manifest.chunks.find(c => c.id === chunkId)!;
      p = source.loadChunk(chunkId).then(c => c.sections.forEach((s, k) => sections.current.set(info.firstSection + k, s)));
      chunkLoads.current.set(chunkId, p);
      p.catch(() => chunkLoads.current.delete(chunkId));
    }
    return p;
  }, [source, manifest]);

  const loaded = useCallback((i: number) => sections.current.has(units[i].from) && sections.current.has(units[i].to), [units]);
  const ensure = useCallback(async (lo: number, hi: number) => {
    const ids = new Set<string>();
    for (let s = units[lo].from; s <= units[hi].to; s++) if (!sections.current.has(s)) ids.add(scrollMap[s].chunkId);
    if (ids.size) await Promise.all([...ids].map(loadChunk));
  }, [units, scrollMap, loadChunk]);

  /** Change the window, keeping the text under the reader where it is; resolves once it is painted. */
  const show = useCallback((next: Win, keep = true) => new Promise<void>(done => {
    const w = winRef.current;
    if (keep && w) {
      const stay = units[Math.max(w.lo, next.lo)];
      const el = document.getElementById(`sec-${stay.id}`);
      const inWindow = el && Math.max(w.lo, next.lo) <= Math.min(w.hi, next.hi);
      // the first unit on screen that survives the change
      let at = el;
      if (inWindow) for (let k = Math.max(w.lo, next.lo); k <= Math.min(w.hi, next.hi); k++) {
        const e = document.getElementById(`sec-${units[k].id}`);
        if (e && e.getBoundingClientRect().bottom > 45) { at = e; break; }
      }
      anchor.current = at && inWindow ? { id: at.id, top: at.getBoundingClientRect().top } : null;
    } else anchor.current = null;
    if (w && w.lo === next.lo && w.hi === next.hi) { done(); return; }
    painted.current.push(done);
    winRef.current = next;
    setWin(next);
  }), [units]);

  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (a) {
      const el = document.getElementById(a.id);
      const moved = el ? el.getBoundingClientRect().top - a.top : 0;
      if (Math.abs(moved) > 0.5) pageScrollTo(pageScrollY() + moved);
    }
    refreshReadingMarks();
    for (const done of painted.current.splice(0)) done();
  }, [win]);

  /** Put a page's mark just under the header. */
  const land = useCallback((id: string, page: number) => {
    const sec = document.getElementById(`sec-${id}`);
    if (!sec) return;
    let at: HTMLElement = sec;
    for (const m of sec.querySelectorAll<HTMLElement>('.pg[data-page]')) { if (Number(m.dataset.page) <= page) at = m; else break; }
    const bar = document.querySelector<HTMLElement>('.appbar')?.offsetHeight ?? 45;
    const first = page <= 1;
    pageScrollTo(first ? 0 : pageScrollTopFor(at.getBoundingClientRect().top) - bar - 6);
  }, []);

  const jumpTo = useCallback(async ({ id, page }: ScrubTarget, opts: JumpOpts = {}): Promise<boolean> => {
    let i = Number(id.slice(1));
    if (!(i >= 0 && i < n)) return true;
    const planNow = () => { const w = winRef.current; return w ? reachPlan(i, w.lo, w.hi, loaded(i), costs) : 'replace'; };
    let plan = planNow();
    if (plan === 'replace' && opts.held) {
      await new Promise<void>(r => setTimeout(r, REPLACE_DWELL_MS));
      // Go where the thumb points now. Giving the jump up because it moved would starve a continuous drag.
      ({ id, page } = opts.latest?.() ?? { id, page });
      i = Number(id.slice(1));
      plan = planNow();
    }
    if (plan === 'have') { if (!opts.glide) land(id, Number(page)); return true; }
    const g = ++gen.current;
    busy.current = true;
    try {
      const w = winRef.current;
      let next: Win;
      if (plan === 'extend-down') next = { lo: w!.lo, hi: Math.min(n - 1, i + 2) };
      else if (plan === 'extend-up') next = { lo: Math.max(0, i - 2), hi: w!.hi };
      else {
        // A leap: only what the screen needs, so a sweeping thumb does not wait on pages it has left.
        next = { lo: Math.max(0, i - 1), hi: i };
        for (let cost = 0; next.hi < Math.min(n - 1, i + 5) && (cost < LAND_COST || units[next.hi].end - Number(page) < LAND_PAGES);) cost += costs[++next.hi];
      }
      await ensure(next.lo, next.hi);
      if (g !== gen.current) return true;
      await show(next, plan !== 'replace');
      if (plan === 'replace') land(id, Number(page));
      else if (!opts.glide) land(id, Number(page));
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      if (g === gen.current) busy.current = false;
    }
    return true;
  }, [n, units, costs, loaded, ensure, show, land]);

  const goToPage = useCallback((page: number) => {
    const i = unitAt(units, page);
    return jumpTo({ id: units[i].id, page: String(page) });
  }, [units, jumpTo]);

  // Open where this tab last was in the document. A new model (the screen crossed the narrow line) keeps the window.
  useEffect(() => {
    let live = true;
    winRef.current = null;
    setWin(null);
    const page = Math.min(pageCount, savedPage(docId));
    void (async () => {
      const i = unitAt(units, page);
      const next = { lo: Math.max(0, i - 2), hi: Math.min(n - 1, i + 5) };
      try {
        await ensure(next.lo, next.hi);
        if (!live) return;
        await show(next, false);
        if (page > 1) land(units[i].id, page);
        else pageScrollTo(0);
      } catch (e) { if (live) setError((e as Error).message); }
    })();
    return () => { live = false; };
  }, [units, n, docId, pageCount, ensure, show, land]);

  useEffect(() => feed.subscribe(() => { const p = Number(feed.get().page); if (p) savePage(docId, p); }), [feed, docId]);

  // Tell the Preview loading bar when the opening pages are painted, or could not be loaded.
  const readyTold = useRef(false);
  useEffect(() => {
    if (!onReady || readyTold.current) return;
    if (win || error) { readyTold.current = true; onReady(win ? undefined : error); }
  }, [win, error, onReady]);

  // Extend the window as either end comes near.
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const w = winRef.current;
      // A held scroll bar asks for its own sections (jumpTo); widening under it only adds work per frame.
      if (!w || busy.current || document.querySelector('.pdx.is-drag, .pdx.is-box')) return;
      const locked = document.documentElement.classList.contains('book-bar-hidden') || frame.current?.dataset.tocReleased === '1';
      const host = locked && frame.current ? frame.current : document.documentElement;
      const y = pageScrollY(), view = host.clientHeight;
      const down = w.hi < n - 1 && host.scrollHeight - y - view < EDGE_PX;
      const up = w.lo > 0 && y < EDGE_PX;
      if (!down && !up) return;
      let { lo, hi } = w;
      if (down) hi = Math.min(n - 1, hi + 4);
      else lo = Math.max(0, lo - 3);
      let cost = 0;
      for (let k = lo; k <= hi; k++) cost += costs[k];
      while (cost > KEEP_COST && hi - lo > 8) cost -= down ? costs[lo++] : costs[hi--];
      busy.current = true;
      const g = ++gen.current;
      ensure(lo, hi).then(() => (g === gen.current ? show({ lo, hi }) : undefined))
        .catch(e => setError((e as Error).message))
        .finally(() => { if (g === gen.current) { busy.current = false; on(); } });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(check); };
    document.addEventListener('scroll', on, { passive: true, capture: true });
    on();
    return () => { document.removeEventListener('scroll', on, { capture: true }); cancelAnimationFrame(raf); };
  }, [n, costs, ensure, show, win === null]);

  const verses = useMemo(() => scrollMap.length > 0 && /\b(Bible|Version)\b/.test(manifest.title), [scrollMap, manifest.title]);
  const mounted: number[] = [];
  if (win) for (let i = win.lo; i <= Math.min(win.hi, n - 1); i++) if (loaded(i)) mounted.push(i);
  const display = settings.scrollbar || settings.magnifier;

  return (
    <>
      <div ref={frame} id={BOOK_SCROLL_ID} className="book-scroll">
        <header className={tocAdvanced ? 'appbar bookbar toc-behind' : 'appbar bookbar'} data-fixed-height>
          <div className="appbar-in">
            <a className="app-back" href="#/" aria-label="Back" onClick={e => { if (history.state?.app) { e.preventDefault(); history.back(); } }}><BackIcon /></a>
            <Title feed={feed} headings={model.headings} fallback={manifest.title} />
            <span className="bar-end">
              <PageNow feed={feed} label={label} />
              {menu?.(() => setToc(true))}
            </span>
          </div>
        </header>
        <main className="wrap">
          {error && <p className="error" role="alert">{error}</p>}
          {!win && !error && <p className="loading">Opening…</p>}
          <article className="doc" data-testid="document">
            {win?.lo === 0 && (
              <div className="title-page">
                <h1>{manifest.title}</h1>
                {manifest.author && <p>{manifest.author}</p>}
                <p className="small">{manifest.source} · {manifest.license}</p>
              </div>
            )}
            {mounted.map(i => (
              <UnitView key={units[i].id} unit={units[i]} sections={sectionsOf(sections.current, units[i])} starts={starts} pageCount={pageCount} verses={verses} label={label} />
            ))}
            {win?.hi === n - 1 && <p className="the-end">❦</p>}
          </article>
        </main>
      </div>
      {display && !tocAdvanced && (
        <PageDisplay titles={model.titles} headTitles={model.headings} reading={feed} scrub={units} outline={model.outline} onJump={jumpTo}
          bar={settings.scrollbar} map={settings.scrollbar} magnify={settings.magnifier} fastAutoShow={settings.fastAutoShow} gateConfig={gateForSensitivity(settings.sensitivity)} idleMs={settings.fadeSec * 1000} formatPage={formatPage} fitBand />
      )}
      {toc && <Contents entries={subsectionIndex} pos={Number(feed.get().page ?? 1) - 1} pageCount={pageCount} onClose={() => setToc(false)} onAdvanced={onTocAdvanced} onPick={p => { setToc(false); void goToPage(Math.min(pageCount, Math.floor(p) + 1)); }} />}
    </>
  );
}

/** The unit's sections, the same array while they are the same sections, so a unit is painted once. */
const cache = new WeakMap<Section, Section[]>();
function sectionsOf(map: Map<number, Section>, unit: { from: number; to: number }): Section[] {
  const first = map.get(unit.from)!;
  let list = cache.get(first);
  if (!list || list.length !== unit.to - unit.from + 1) {
    list = Array.from({ length: unit.to - unit.from + 1 }, (_, k) => map.get(unit.from + k)!);
    cache.set(first, list);
  }
  return list;
}
