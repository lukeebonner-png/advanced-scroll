/** The reader: a window of sections in its own scrolling frame, extended as you near either end
 *  and moved outright for a far jump, so a document of thousands of pages opens at once. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildRail } from '../engine/pageRail';
import { offsetWithin, scrollToTop } from '../engine/pageScroll';
import { indexAtPos } from '../engine/pageScrub';
import { pageLabelAt, type DocumentSource, type Section } from '../engine/schema';
import { gateStep, newGate, type GateState } from '../engine/scrollGate';
import { prefetchPlan, reachPlan } from '../engine/sectionReach';
import { makeStreamQueue } from '../engine/streamQueue';
import { measureReserve } from '../engine/trackReserve';
import { useSettings } from '../lib/settings';
import { Contents } from './Contents';
import { Magnifier } from './Magnifier';
import { makePlace } from './place';
import { ScrollBarFuzzBox } from './ScrollBarFuzzBox';
import { SectionView } from './SectionView';

/** painting cost kept mounted before the far end is let go */
const KEEP_COST = 2600;
const EDGE_PX = 1400;
/** the reading line, px under the frame's top */
const LINE = 28;

interface Win { lo: number; hi: number }

export function Reader({ source, toolbar }: { source: DocumentSource; toolbar?: React.ReactNode }) {
  const { manifest, scrollMap, subsectionIndex } = source;
  const settings = useSettings();
  const n = scrollMap.length, pageCount = manifest.pageCount;
  const starts = useMemo(() => scrollMap.map(e => e.scrollRatio * pageCount), [scrollMap, pageCount]);
  const costs = useMemo(() => scrollMap.map(e => e.renderCost), [scrollMap]);
  const parts = useMemo(() => buildRail(scrollMap), [scrollMap]);
  const labelAt = useCallback((pos: number) => pageLabelAt(manifest, Math.max(0, Math.min(pageCount - 1, Math.floor(pos)))), [manifest, pageCount]);
  const endOf = (i: number) => (i + 1 < n ? starts[i + 1] : pageCount);

  const root = useRef<HTMLDivElement>(null), head = useRef<HTMLElement>(null), frame = useRef<HTMLDivElement>(null);
  const place = useMemo(makePlace, [source]);
  const sections = useRef(new Map<number, Section>());
  const chunkLoads = useRef(new Map<string, Promise<void>>());
  const [win, setWin] = useState<Win | null>(null);
  const winRef = useRef<Win | null>(null);
  winRef.current = win;
  const pending = useRef<{ i: number; frac: number } | null>(null);
  const anchor = useRef<{ i: number; top: number } | null>(null);
  const [error, setError] = useState('');
  const [current, setCurrent] = useState(0);
  const [page, setPage] = useState(labelAt(0));
  const [toc, setToc] = useState(false);
  const queue = useMemo(() => makeStreamQueue(cb => requestAnimationFrame(cb), id => cancelAnimationFrame(id)), []);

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

  const ensure = useCallback((lo: number, hi: number) => {
    const ids = new Set<string>();
    for (let i = lo; i <= hi; i++) if (!sections.current.has(i)) ids.add(scrollMap[i].chunkId);
    return ids.size ? Promise.all([...ids].map(loadChunk)).then(() => {}) : Promise.resolve();
  }, [loadChunk, scrollMap]);

  const sectionEl = (i: number) => frame.current?.querySelector<HTMLElement>(`section[data-i="${i}"]`) ?? null;

  /** The place at the reading line. */
  const readPlace = useCallback(() => {
    const el = frame.current;
    if (!el) return;
    const line = el.getBoundingClientRect().top + LINE + 1;
    const list = el.querySelectorAll<HTMLElement>('section[data-i]');
    let found: HTMLElement | null = list[0] ?? null;
    for (const s of list) { if (s.getBoundingClientRect().top <= line) found = s; else break; }
    if (!found) return;
    const i = Number(found.dataset.i), r = found.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (line - 1 - r.top) / Math.max(1, r.height)));
    const atEnd = winRef.current?.hi === n - 1 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    const pos = atEnd ? pageCount - 0.001 : Math.min(pageCount - 0.001, starts[i] + frac * (endOf(i) - starts[i]));
    place.set(Math.max(0, pos));
    setCurrent(i);
    setPage(labelAt(pos));
  }, [starts, pageCount, place, labelAt, n]); // eslint-disable-line

  // ---- the magnifier comes up for a scroll that is really moving, and fades at rest
  const [shown, setShown] = useState(false);
  const holds = useRef(0), fade = useRef(0), gate = useRef<GateState | null>(newGate()), quiet = useRef(0);
  const poke = useCallback(() => {
    setShown(true);
    clearTimeout(fade.current);
    if (!holds.current) fade.current = window.setTimeout(() => setShown(false), settings.fadeMs);
  }, [settings.fadeMs]);
  const hold = useCallback((on: boolean) => {
    holds.current = Math.max(0, holds.current + (on ? 1 : -1));
    queue.held(holds.current > 0);
    poke();
  }, [poke, queue]);
  // the rail and the box each report a hold once; a pointer resting on the box is one more
  const boxHolds = useRef({ box: false, rail: false });
  const holdBox = useCallback((on: boolean) => { if (boxHolds.current.box !== on) { boxHolds.current.box = on; hold(on); } }, [hold]);
  const holdRail = useCallback((on: boolean) => { if (boxHolds.current.rail !== on) { boxHolds.current.rail = on; hold(on); } }, [hold]);
  useEffect(() => () => clearTimeout(fade.current), []);

  const scrollTo = useCallback((i: number, frac: number) => {
    const el = frame.current, s = sectionEl(i);
    if (!el || !s) return false;
    quiet.current = performance.now() + 120; // our own scroll is not the reader moving
    gate.current = newGate();
    scrollToTop(el, offsetWithin(el, s) + frac * s.offsetHeight - (frac > 0.001 || i > 0 ? LINE : LINE * 2));
    readPlace();
    return true;
  }, [readPlace]);

  // one jump at a time, always to the latest place asked for
  const want = useRef<number | null>(null), busy = useRef(false);
  const jump = useCallback((pos: number) => {
    want.current = pos;
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      try {
        while (want.current != null) {
          const p = want.current;
          want.current = null;
          const i = indexAtPos(starts, p);
          const frac = Math.min(1, Math.max(0, (p - starts[i]) / Math.max(1e-6, endOf(i) - starts[i])));
          const w = winRef.current;
          const plan = w ? reachPlan(i, w.lo, w.hi, sections.current.has(i), costs) : 'replace';
          if (plan === 'have' && scrollTo(i, frac)) { place.set(p); continue; }
          queue.focus(String(i));
          const lo = plan === 'extend-down' ? w!.lo : Math.max(0, i - 1);
          const hi = plan === 'extend-up' ? w!.hi : Math.min(n - 1, i + 2);
          await ensure(lo, hi);
          pending.current = { i, frac };
          anchor.current = null;
          const next = { lo, hi };
          winRef.current = next;
          setWin(next);
          await new Promise(requestAnimationFrame);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        busy.current = false;
      }
    })();
  }, [starts, costs, ensure, scrollTo, n, place, queue]); // eslint-disable-line

  const jumpAndShow = useCallback((pos: number) => { jump(pos); poke(); }, [jump, poke]);

  /** Grow the window toward whichever end is near, keeping the text on screen where it is. */
  const growing = useRef(false);
  const maintain = useCallback(async () => {
    const el = frame.current, w = winRef.current;
    if (!el || !w || growing.current || busy.current) return;
    const down = w.hi < n - 1 && el.scrollHeight - el.scrollTop - el.clientHeight < EDGE_PX;
    const up = w.lo > 0 && el.scrollTop < EDGE_PX;
    if (!down && !up) return;
    growing.current = true;
    try {
      const next = { ...w };
      if (down) next.hi = w.hi + 1; else next.lo = w.lo - 1;
      await ensure(next.lo, next.hi);
      if (winRef.current !== w) return;
      let cost = 0;
      for (let i = next.lo; i <= next.hi; i++) cost += costs[i];
      const first = sectionEl(w.lo);
      // let the far end go, never anything near the screen
      const view = el.getBoundingClientRect();
      while (cost > KEEP_COST && next.hi - next.lo > 2) {
        const far = down ? next.lo : next.hi, s = sectionEl(far);
        if (!s) break;
        const r = s.getBoundingClientRect();
        if (down ? r.bottom > view.top - EDGE_PX : r.top < view.bottom + EDGE_PX) break;
        cost -= costs[far];
        if (down) next.lo++; else next.hi--;
      }
      const keep = sectionEl(Math.max(next.lo, Math.min(next.hi, w.lo))) ?? first;
      anchor.current = keep ? { i: Number(keep.dataset.i), top: keep.getBoundingClientRect().top } : null;
      winRef.current = next;
      setWin(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      growing.current = false;
    }
  }, [ensure, costs, n]);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || !win) return;
    const p = pending.current, a = anchor.current;
    pending.current = anchor.current = null;
    if (p) scrollTo(p.i, p.frac);
    else if (a) {
      const s = sectionEl(a.i);
      if (s) { quiet.current = performance.now() + 120; el.scrollTop += s.getBoundingClientRect().top - a.top; }
    }
    readPlace();
    const t = window.setTimeout(() => void maintain(), 30);
    // ask ahead for what the window will reach next
    for (const k of prefetchPlan(costs, win.lo, win.hi, i => sections.current.has(i))) void loadChunk(scrollMap[k].chunkId).catch(() => {});
    return () => clearTimeout(t);
  }, [win]); // eslint-disable-line

  // open at the start
  useEffect(() => {
    sections.current.clear();
    chunkLoads.current.clear();
    setWin(null);
    winRef.current = null;
    setError('');
    let live = true;
    void ensure(0, 0).then(() => {
      if (!live) return;
      winRef.current = { lo: 0, hi: 0 };
      setWin(winRef.current);
      // fill the screen one section a frame
      const off = queue.add({
        id: '0', order: 0,
        step: () => {
          const el = frame.current, w = winRef.current;
          if (!el || !w || !live) return off();
          if (el.scrollHeight - el.scrollTop > el.clientHeight + EDGE_PX || w.hi >= n - 1) return off();
          void maintain();
        },
      });
    }).catch(e => setError((e as Error).message));
    return () => { live = false; };
  }, [source]); // eslint-disable-line

  const ticking = useRef(0);
  const onScroll = () => {
    if (ticking.current) return;
    ticking.current = requestAnimationFrame(() => {
      ticking.current = 0;
      const el = frame.current;
      if (!el) return;
      readPlace();
      const now = performance.now();
      if (now > quiet.current) {
        const r = gateStep(gate.current, { t: now, y: el.scrollTop, vh: el.clientHeight });
        gate.current = r.state;
        if (r.fast || (shown && !holds.current)) poke();
      }
      void maintain();
    });
  };

  // the bar never moves when a long title wraps: the header keeps the height of its tallest title
  useLayoutEffect(() => {
    const header = head.current!;
    const measure = () => {
      header.style.minHeight = '';
      const longest = [...scrollMap].sort((a, b) => b.label.length - a.label.length).slice(0, 8);
      const r = measureReserve(header, Object.fromEntries(longest.map(e => [e.id, e.heading || manifest.title])));
      header.style.minHeight = `${r.top}px`;
    };
    measure();
    void document.fonts?.ready.then(measure);
    let width = header.clientWidth;
    const ro = new ResizeObserver(() => { if (header.clientWidth !== width) { width = header.clientWidth; measure(); } });
    ro.observe(header);
    return () => ro.disconnect();
  }, [source, settings.textSize]); // eslint-disable-line

  // headings above an untitled stretch still name it
  const title = useMemo(() => {
    for (let i = current; i >= 0; i--) if (scrollMap[i]?.heading) return scrollMap[i].heading;
    return manifest.title;
  }, [current, scrollMap, manifest]);

  const mounted: number[] = [];
  if (win) for (let i = win.lo; i <= win.hi; i++) if (sections.current.has(i)) mounted.push(i);
  const verses = manifest.id === 'kjv' || manifest.id === 'asv';

  return (
    <div ref={root} className={`reader${settings.scrollbar ? ' has-rail' : ''}`}>
      <header ref={head} className="reader-head">
        <div className="reader-title">
          <span className="reader-doc">{manifest.title}</span>
          <span className="reader-part" data-doc-title>{title}</span>
        </div>
        <div className="reader-tools">
          <button onClick={() => setToc(t => !t)} aria-expanded={toc}>Contents</button>
          {settings.magnifier && <button onClick={() => (shown ? (clearTimeout(fade.current), setShown(false)) : poke())} aria-pressed={shown}>Magnify</button>}
          {toolbar}
        </div>
      </header>
      <div className="reader-body">
        <div ref={frame} className="reader-scroll" onScroll={onScroll} tabIndex={0} aria-label={manifest.title}>
          <article className="column">
            {error && <p className="error" role="alert">{error}</p>}
            {!win && !error && <p className="loading">Opening…</p>}
            {win?.lo === 0 && (
              <div className="title-page">
                <h1>{manifest.title}</h1>
                {manifest.author && <p>{manifest.author}</p>}
                <p className="small">{manifest.source} · {manifest.license}</p>
              </div>
            )}
            {mounted.map(i => (
              <SectionView key={scrollMap[i].id} section={sections.current.get(i)!} index={i} start={starts[i]} end={endOf(i)} verses={verses} labelAt={labelAt} />
            ))}
            {win?.hi === n - 1 && <p className="the-end">❦</p>}
          </article>
        </div>
        {settings.magnifier && (
          <Magnifier place={place} entries={subsectionIndex} pageCount={pageCount} visible={shown} labelAt={labelAt}
            onJump={jumpAndShow} onHold={holdBox} onWheelThrough={dy => { if (frame.current) frame.current.scrollTop += dy; poke(); }} />
        )}
        {settings.scrollbar && (
          <ScrollBarFuzzBox place={place} parts={parts} pageCount={pageCount} labelAt={labelAt} onJump={jumpAndShow} onHold={holdRail} />
        )}
        {toc && <Contents entries={subsectionIndex} pos={place.pos} pageCount={pageCount} onClose={() => setToc(false)} onPick={p => { setToc(false); jump(p); }} />}
      </div>
      <footer className="reader-foot" data-testid="page-indicator">Page {page} <span>of {manifest.pageLabels?.[pageCount - 1] ?? pageCount.toLocaleString('en-US')}</span></footer>
    </div>
  );
}
