'use client';
/** The Whole Book's page bar: a slim handle always on the right edge at the current page. At rest the
 *  handle is all there is. Once a scroll is clearly moving through the pages, or while the handle is
 *  held, a fine map of the book's parts shows down that edge for the bar's whole height. The right
 *  third of the screen is that map: the handle keeps every pixel of the bar, so a finger can land
 *  on a page in a book of 800, and the parts' names wrap inside the third instead of running across
 *  the page. The magnifier stays to the left of that edge. The foot of the left two-thirds rises as
 *  a fuzzy band about a third of the screen tall; it never covers the map and never shortens it.
 *  The contents entry you are in is named in the header, and the printed page sits at the bottom of
 *  the band. Between them the book's headings glide, held in the centre of the band except at the
 *  very top and bottom of the book. A division, a section, and a heading each have their own size
 *  of type. Drag the handle and the book moves with it, in proportion, with the same
 *  glide the magnifier uses, so a jerky finger does not step the page. Everything slides away
 *  after a pause. The band's height is a fixed share of the screen. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PAGE_DISPLAY_IDLE_MS } from './pageDisplay';
import { measureReserve, TRACK_GAP } from './trackReserve';
import { barAtFraction, barAtOrdinal, buildScrub, fractionAtLine, fractionAtOffset, fractionCovered, fractionOf, scrollTopAim, targetAt, thumbOffset, thumbTopForPointer, type ScrubSection, type ScrubTarget } from './pageScrub';
import { bookScrollEl, pageScrollY } from './pageScroll';
import { onReadingMarks, readingLine, readingSpine } from './readingMarks';
import type { JumpOpts } from './sectionReach';
import { streamQueue } from './streamQueue';
import { createThumbChase } from './thumbChase';
import { gateStep, GATE, type GateConfig, type GateState } from './scrollGate';
import { buildRail, partAt, placeFitted, placeTitles, thumbClearance } from './pageRail';
import { buildRibbon, ribbonFromStrips, layoutRibbon, nameBlocks, NAME_BLOCK, loupeCentre, setRibbonPlaces, ribbonFocus, ribbonHere, ribbonOrdinal } from './pageLoupe';
import { followAt, followSmooth, GLIDE_MS, glideToward } from './glide';
import type { BookOutline } from './outline';
import { usePlace, type PlaceFeed } from './usePageNow';

/** The thumb's touch target: at least 44px each way. Its centre sits on its page, so the rail of
 *  parts runs half a thumb in from each end of the track. */
const THUMB_W = 44;
const THUMB_H = 56;
const KEYS = new Set(['PageDown', 'PageUp', 'Home', 'End', ' ', 'Spacebar']);

const NO_OUTLINE: BookOutline = {};
/** The reader's thumb on the bar, as the edge titles feel it on a phone: a round pad reaching
 *  `reach` px left past the titles' right edge at its widest, and `radius` px up and down from the
 *  finger (see thumbClearance). Fixed in screen px, so it is the same shape at every text size, wrap
 *  and place on the bar; only each title's own edge, top corner to bottom corner, varies. */
const THUMB_PAD = { radius: 64, reach: 46 };

export function PageDisplay({ titles, reading, scrub, strips, outline = NO_OUTLINE, onJump, bar = true, magnify = true, map = magnify, idleMs = PAGE_DISPLAY_IDLE_MS, headTitles = titles, formatPage, fastAutoShow = true, gateConfig = GATE, fitBand = false }: {
  titles: Record<string, string>;
  /** Where the reader is (the printed page and its contents entry). */
  reading: PlaceFeed;
  /** Each section's own headings and their pages (the magnifier's detail). */
  outline?: BookOutline;
  /** The sections the bar spans, in printed order (the visible ones when the book is narrowed). */
  scrub: (ScrubSection & { group?: string | null })[];
  /** Edge-map strips after a choice narrows the book. Omitted, the bar maps the contents as usual. */
  strips?: (ScrubSection & { group?: string | null; part?: string })[] | null;
  /** Bring the book to a page: resolves once it has landed, false if it has to be asked again. */
  onJump: (target: ScrubTarget, opts?: JumpOpts) => Promise<boolean>;
  /** The handle on the right. Off, the book keeps the browser's own bar. */
  bar?: boolean;
  /** The heading magnifier. */
  magnify?: boolean;
  /** The map of the parts beside the handle. It follows `magnify` unless set. */
  map?: boolean;
  /** How long the display stays up once the reader is at rest, in ms. */
  idleMs?: number;
  /** The names the header shows, where they differ from the magnifier's. */
  headTitles?: Record<string, string>;
  /** How a page is written in the magnifier, when the printed label is not the page's number. */
  formatPage?: (page: string) => string;
  /** Fast manual scrolling (and a keyboard page jump) brings the display up by itself. Off, only holding
   *  the handle or the magnifier does, and fast scrolling leaves the page alone. Default on. */
  fastAutoShow?: boolean;
  /** The fast-scroll trigger. Defaults to GATE, today's thresholds. */
  gateConfig?: GateConfig;
  /** Hold the blue to the part's own strip and title, shared with no neighbour (see placeFitted). Off,
   *  it spans the strip and the title wherever that lands. */
  fitBand?: boolean;
}) {
  const written = useRef(formatPage);
  written.current = formatPage;
  const idle = useRef(idleMs);
  idle.current = idleMs;
  const autoShow = useRef(fastAutoShow);
  autoShow.current = fastAutoShow;
  const gateCfg = useRef(gateConfig);
  gateCfg.current = gateConfig;
  const fit = useRef(fitBand);
  fit.current = fitBand;
  const magnifyRef = useRef(magnify);
  magnifyRef.current = magnify;
  const { page, section } = usePlace(reading);
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const [dragView, setDragView] = useState<{ page: string; section: string } | null>(null);
  const mapped = strips ?? scrub;
  const model = useMemo(() => buildScrub(mapped), [mapped]);
  const rail = useMemo(() => buildRail(mapped), [mapped]);
  const railEl = useRef<HTMLDivElement>(null);
  const colEl = useRef<HTMLDivElement>(null);
  const bodyEl = useRef<HTMLDivElement>(null);
  const midEl = useRef<HTMLDivElement>(null);
  const loupeEl = useRef<HTMLDivElement>(null);
  const blueEl = useRef<HTMLDivElement>(null);
  const hereBandEl = useRef<HTMLDivElement>(null);
  /** Starts the display's frame loop if it has gone idle. */
  const wakeTick = useRef<() => void>(() => {});
  const washEl = useRef<HTMLDivElement>(null);
  /** Where the edge titles sit, set only when the part, the rail or a size changes. */
  const mapAim = useRef({ tops: [] as number[], heights: [] as number[], els: [] as HTMLElement[], blue: null as [number, number] | null, fuzzW: 0 });
  const live = useRef({ model, onJump }); live.current = { model, onJump };
  /** Where the dragged thumb (or magnifier list) points now. */
  const aimed = useRef<ScrubTarget | null>(null);
  const trackPx = useRef(0);
  const dragging = useRef(false);
  const landing = useRef(false);
  const curF = useRef(0);
  /** The grab in progress: `grab` is how far the pointer sat below the thumb's top when it was
   *  taken, `y` the pointer's latest viewport Y. Kept so a shifting track can be re-pinned. */
  const drag = useRef<{ grab: number; y: number; startY: number; moved: boolean; target: ScrubTarget | null; raf: number; id: number;
    /** Set when the magnifier itself is held rather than the thumb: where its list stood when taken. */
    box?: { focus: number; ord: number } } | null>(null);
  /** The magnifier's headings on the bar, for turning a drag on the list back into a place. */
  const ribbonRef = useRef<readonly { y: number; ord: number }[]>([]);
  const api = useRef<{ show: () => void; hold: () => void }>({ show() {}, hold() {} });
  /** The book offset the handle is asking for, and whether a glide is still catching up after release. */
  const bookWant = useRef<number | null>(null);
  const settling = useRef(false);
  /** Whether `bookWant` is the exact place for the thumb, or only as far as the painted pages go for now. */
  const aimExact = useRef(true);
  /** What the held thumb points at. Set only when it changes, so a drag re-renders once per page, not per frame. */
  const pointAt = useCallback((page: string, section: string) => {
    setDragView(v => (v && v.page === page && v.section === section ? v : { page, section }));
  }, []);

  const place = useCallback((f: number) => {
    const t = thumb.current;
    if (t) t.style.transform = `translateY(${thumbOffset(f, trackPx.current, THUMB_H).toFixed(1)}px)`;
  }, []);

  // The thumb's top is derived from the pointer and the track's current screen position, not from
  // the offset recorded at pointer-down. The title bar and the browser chrome move that track while
  // a finger is down; adding the finger's travel to the old offset then leaves the thumb a fixed
  // gap away from the finger for the rest of the drag.
  const pinToPointer = useCallback(() => {
    const d = drag.current, tr = track.current;
    if (!d) return null;
    if (d.box) {
      // The list moves with the finger, px for px: a finger going up brings later headings to the dot.
      // Nothing is read from the page.
      const last = Math.max(1, live.current.model.total - 1);
      const ord = ribbonOrdinal(ribbonRef.current, d.box.focus - (d.y - d.startY), d.box.focus, d.box.ord);
      const at = Math.min(1, Math.max(0, ord / last));
      curF.current = at;
      place(at);
      return at;
    }
    if (!tr) return null;
    const rect = tr.getBoundingClientRect();
    const h = rect.height || tr.clientHeight;
    trackPx.current = h;
    const y = thumbTopForPointer(d.y, rect.top, d.grab, h, THUMB_H);
    const f = fractionAtOffset(y, h, THUMB_H);
    curF.current = f;
    place(f);
    return f;
  }, [place]);

  // The thumb follows the text continuously (not while the reader holds it). A page number only
  // changes at a rule, so the place between rules is read from where those rules sit.
  const syncThumb = useCallback(() => {
    if (dragging.current || landing.current || settling.current) return;
    const f = fractionAtLine(live.current.model, readingSpine(), readingLine(pageScrollY()));
    curF.current = f ?? fractionOf(live.current.model, section, page);
    place(curF.current);
  }, [place, section, page]);
  const syncThumbRef = useRef(syncThumb);
  syncThumbRef.current = syncThumb;

  useEffect(() => { syncThumb(); }, [syncThumb]);

  // The bar's top is the tallest header that can appear (for this width and text size), reserved
  // once and held. It is measured here, before the first paint, and again only when the width, the
  // text size or the fonts change; never on scroll and never as a header grows or shrinks. Until it
  // is final (the fonts it was measured with are in), the bar stays hidden, so its first painted
  // frame is already in its final place.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const doc = document.documentElement;
    let key = '';
    let alive = true;
    let raf = 0;
    const waitForSize = () => {
      if (raf) return;
      const poll = () => {
        raf = 0;
        if (!alive) return;
        const b = document.querySelector<HTMLElement>('.appbar.bookbar') ?? document.querySelector<HTMLElement>('.appbar');
        const r = b?.getBoundingClientRect();
        if (!r || (r.width > 0 && r.height > 0)) apply(true);
        else raf = requestAnimationFrame(poll);
      };
      raf = requestAnimationFrame(poll);
    };
    const settle = () => {
      // A drag keeps the grabbed point on the pointer; the track only ever moves on a resize or a
      // text-size change, and the thumb is re-derived from the pointer or from the page.
      if (dragging.current) pinToPointer();
      else { trackPx.current = track.current?.clientHeight ?? 0; syncThumbRef.current(); }
    };
    const apply = (force: boolean) => {
      const bar = document.querySelector<HTMLElement>('.appbar.bookbar') ?? document.querySelector<HTMLElement>('.appbar');
      const k = [Math.round((bar?.getBoundingClientRect().width ?? 0) * 10), doc.getAttribute('data-text') ?? '', doc.style.getPropertyValue('--book-size')].join('|');
      if (!force && k === key && el.classList.contains('pd-reserved')) return;
      // Streaming can hydrate the book while it still sits in a hidden container, where the header has no
      // size. There is nothing to measure yet: stay hidden and measure on the first frame it has a size,
      // before that frame is painted (a frame callback runs ahead of paint; it stops as soon as it measures).
      if (bar) {
        const rect = bar.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
          el.classList.remove('pd-reserved');
          waitForSize();
          return;
        }
      }
      key = k;
      const r = bar ? measureReserve(bar, titles) : null;
      const top = r ? r.top : TRACK_GAP;
      if (el.style.getPropertyValue('--pd-top') !== top + 'px') { el.style.setProperty('--pd-top', top + 'px'); settle(); }
      if (r) { el.dataset.reserveHeader = String(r.header); el.dataset.reserveFrom = r.worstId ?? ''; }
      // measuring lays the title out, which starts any font it needs; wait for those, then settle
      if (document.fonts && document.fonts.status === 'loading') { el.classList.remove('pd-reserved'); return; }
      el.classList.add('pd-reserved');
    };
    apply(true);
    const again = () => { if (alive) apply(true); };
    document.fonts?.ready.then(again);
    document.fonts?.addEventListener?.('loadingdone', again);
    const onSize = () => apply(false);
    window.addEventListener('resize', onSize, { passive: true });
    const mo = new MutationObserver(onSize);
    mo.observe(doc, { attributes: true, attributeFilter: ['data-text'] });
    return () => {
      alive = false;
      window.removeEventListener('resize', onSize);
      document.fonts?.removeEventListener?.('loadingdone', again);
      mo.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [titles, pinToPointer]);

  // Up once the scroll is clearly moving through the pages, away after a pause; always up while the
  // thumb is held. Only the reader's own
  // scrolling counts (wheel, touch, keys, a scrollbar drag), not the book settling its landing, and
  // nothing re-renders per frame: the class is toggled directly.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let shown = false, gate: GateState | null = null, timer: ReturnType<typeof setTimeout> | undefined, epoch = 0;
    let armedUntil = 0, kbdAt = -1e9, lastY = pageScrollY();
    let armT = 0, armY = lastY;
    // A flick just after returning can be delivered before the touch that caused it.
    let missedStart: { t: number; y: number } | null = null;
    let missedEnd: { t: number; y: number } | null = null;
    const measureTrack = () => {
      // A drag keeps the grabbed point on the pointer. Re-placing from the page would snap the
      // thumb to wherever the book is, and the old offset would then track a gap away from the finger.
      if (dragging.current) pinToPointer();
      else { trackPx.current = track.current?.clientHeight ?? 0; syncThumbRef.current(); }
    };
    const hide = () => {
      timer = undefined;
      if (dragging.current || landing.current) { timer = setTimeout(hide, idle.current); return; }
      el.classList.remove('is-on'); shown = false; gate = null;
    };
    const hold = () => {
      if (timer) clearTimeout(timer);
      const mine = epoch;
      timer = setTimeout(() => { if (mine === epoch) hide(); }, idle.current);
    };
    const show = () => {
      wakeTick.current();
      if (!shown) {
        measureTrack();
        if (!dragging.current) place(curF.current);
        el.classList.add('is-on');
        shown = true;
      }
      hold();
    };
    const sample = (now: number, y: number) => {
      if (!gate) gate = { t: armT, y: armY, ema: 0, fastSince: null, fastY: null };
      const r = gateStep(gate, { t: now, y, vh: window.innerHeight }, gateCfg.current);
      gate = r.state;
      const kbd = now - kbdAt < 1200; // a keyboard page jump counts as fast
      // The speed threshold only summons it. Once up, any move keeps it, and it goes only after a rest.
      // With auto-show off the fast scroll leaves the page alone, unless the magnifier is off anyway:
      // then the scroll only brings up the scroll bar's map, which this setting does not govern.
      const summon = autoShow.current || !magnifyRef.current;
      if (!shown) { if ((r.fast || kbd) && summon) show(); } else if (summon) hold();
    };
    const dropGesture = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      gate = null;
      missedStart = null;
      missedEnd = null;
      armedUntil = 0;
      epoch++;
      if (shown) { el.classList.remove('is-on'); shown = false; }
    };
    const arm = () => {
      const now = performance.now();
      const start = missedStart, end = missedEnd;
      const caught = !!(start && end && now - end.t <= 500);
      missedStart = null;
      missedEnd = null;
      // A new gesture starts here. Later input in the same gesture must not move this origin,
      // or a flick that arrives as one scroll event has nothing to be measured against.
      if (now > armedUntil) {
        armT = caught ? start!.t : now;
        armY = caught ? start!.y : pageScrollY();
      }
      armedUntil = now + 1000;
      if (!caught || !start || !end) return;
      // The scroll landed before its touch, so the clock collapsed. Credit the time a finger
      // needs to cover that distance, or the magnifier never sees the flick.
      const dist = Math.abs(end.y - start.y) / Math.max(1, window.innerHeight);
      const elapsed = Math.max(16, end.t - start.t, now - start.t);
      const credited = dist >= gateCfg.current.minScreens
        ? Math.max(elapsed, Math.min(400, dist / gateCfg.current.onSpeed * 1000))
        : elapsed;
      sample(start.t + credited, end.y);
    };
    const onKey = (e: KeyboardEvent) => { arm(); if (KEYS.has(e.key)) kbdAt = performance.now(); };
    const onScroll = () => {
      const now = performance.now(), y = pageScrollY();
      const prevY = lastY;
      const moved = Math.abs(y - prevY) >= 1; lastY = y;
      if (!moved || dragging.current || landing.current || settling.current) return;
      // Follow the text on every scroll frame, including a coasting swipe. The display's own
      // gate must not hold this back: it used to leave the thumb on the last page number.
      syncThumbRef.current();
      if (now > armedUntil) {
        // Keep this flick. The touch that owns it often arrives next, once the app has woken.
        if (!missedStart) missedStart = { t: now, y: prevY };
        missedEnd = { t: now, y };
        gate = null;
        // A move the gesture window did not see still counts as moving, so it keeps the display up.
        if (shown) hold();
        return;
      }
      missedStart = null;
      missedEnd = null;
      // Keep the gesture alive through a coast, but never shorten the window a touch just opened.
      // A stray scroll right after returning used to cut it to 300ms and drop the flick that followed.
      armedUntil = Math.max(armedUntil, now + 350);
      sample(now, y);
    };
    const onResume = () => {
      // A frozen gate still has the clock from before the app was away, so the first flick back
      // looks like a pause or a jump and the magnifier stays down.
      lastY = pageScrollY();
      dropGesture();
    };
    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        if (timer) clearTimeout(timer);
        timer = undefined;
        gate = null;
        missedStart = null;
        missedEnd = null;
        armedUntil = 0;
        epoch++;
        return;
      }
      onResume();
    };
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) onResume(); };
    const onResize = () => { measureTrack(); if (!dragging.current) place(curF.current); };
    measureTrack(); place(curF.current);
    const opts = { passive: true } as const;
    const inputs = ['wheel', 'touchstart', 'touchmove', 'pointerdown'] as const;
    for (const t of inputs) window.addEventListener(t, arm, opts);
    window.addEventListener('keydown', onKey, opts);
    // Capture: a scroll inside the book frame does not bubble, and the frame can be a new node
    // after returning. One listener, so the same scroll cannot be counted twice and wipe the speed.
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('resize', onResize, opts);
    window.visualViewport?.addEventListener('resize', onResize);
    api.current = { show, hold };
    return () => {
      for (const t of inputs) window.removeEventListener(t, arm);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('scroll', onScroll, { capture: true });
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
    };
  }, [place, pinToPointer]);

  // Before paint: lock the viewport (see .book-bar-hidden) and keep a restored window
  // offset inside the book frame. Only while this page's own handle is up. Cleared when this
  // reader unmounts, so other pages scroll normally.
  useLayoutEffect(() => {
    if (!bar) return;
    const html = document.documentElement;
    html.classList.add('book-bar-hidden');
    html.dataset.pageBar = '1';
    const take = () => {
      const host = document.getElementById('book-scroll');
      const y = window.scrollY;
      if (host && y) { host.scrollTop = y; window.scrollTo(0, 0); }
    };
    take();
    const id = requestAnimationFrame(take);
    return () => { cancelAnimationFrame(id); html.classList.remove('book-bar-hidden'); delete html.dataset.pageBar; };
  }, [bar]);

  // Dragging the thumb. The thumb does not move on pointer-down: the grab is the pointer's place
  // within the thumb as it already stands. Every move, and any resize while held, puts that same
  // point back on the pointer against the track where it is now.
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag.current) return; // one finger holds the display at a time
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const t = thumb.current!;
    const top = t.getBoundingClientRect().top;
    dragging.current = true;
    drag.current = { grab: e.clientY - top, y: e.clientY, startY: e.clientY, moved: false, target: null, raf: 0, id: e.pointerId };
    api.current.show();
    chase.current!.reset();
    aimed.current = null;
    root.current?.classList.add('is-drag');
    wakeTick.current();
  };
  /** Where the list and the reader stand now, to move the list from. */
  const takeBox = () => {
    const m = live.current.model;
    const f = settling.current ? curF.current : (fractionAtLine(m, readingSpine(), readingLine(pageScrollY())) ?? curF.current);
    curF.current = f;
    const ord = barAtFraction(m, f);
    return { focus: ribbonFocus(ribbonRef.current, ord), ord };
  };
  // A finger on the magnifier scrolls its list, and the book goes to the place the dot then shows.
  // It is the same held drag as the thumb's (one write a frame, the same glide and landing), only the
  // place comes from the list. The list is far shorter than the book, so this moves quickly.
  const onBoxDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag.current || !ribbonRef.current.length) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = takeBox();
    dragging.current = true;
    drag.current = { grab: 0, y: e.clientY, startY: e.clientY, moved: false, target: null, raf: 0, id: e.pointerId, box };
    api.current.show();
    chase.current!.reset();
    aimed.current = null;
    root.current?.classList.add('is-box');
    wakeTick.current();
  };
  // A wheel or trackpad over the magnifier still scrolls the locked book underneath it.
  const onBoxWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const host = bookScrollEl();
    if (host) host.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? host.clientHeight : 1);
  };
  // Touch screens can deliver pointer moves at 120–240Hz. Each move only records the finger; the
  // thumb, the book and the target are worked out once a frame (the display's frame loop takes the
  // pending move first, so nothing lags a frame behind the finger).
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !dragging.current || d.id !== e.pointerId) return;
    d.y = e.clientY;
    if (!d.raf) d.raf = requestAnimationFrame(() => stepDrag(d));
  };
  /** Pin the thumb to the finger and aim the book. False while the press has not yet become a drag. */
  const aimDrag = (d: NonNullable<typeof drag.current>) => {
    // A book still coasting from a flick goes on under a finger that only rests on the list, so the
    // drag is taken from where the book is when the finger first moves, never from where it was.
    if (d.box && !d.moved) {
      if (Math.abs(d.y - d.startY) < 3) return false;
      d.box = takeBox();
    }
    const f = pinToPointer();
    if (f == null) return false;
    if (!d.moved && Math.abs(d.y - d.startY) < 3) return false;
    d.moved = true;
    d.target = targetAt(live.current.model, f);
    aimed.current = d.target;
    if (d.target) streamQueue().focus(d.target.id);
    const marks = readingSpine();
    const model = live.current.model;
    // The book follows the handle in proportion to the bar. Where that page is already on screen,
    // glide to the exact place between its rules. Where it is not, the book keeps gliding a short way
    // past the last painted page while that page loads and paints, instead of stopping at the edge
    // and then leaping when it arrives.
    aimBook(f);
    if (d.target && !fractionCovered(model, marks, f)) follow(d.target);
    else if (d.target) {
      // Bring the next section on a little early, once the thumb is well into this one (but only
      // when this one has finished painting: more of it is coming, and the next would sit too soon).
      const i = model.spans.findIndex(s => s.id === d.target!.id);
      const nxt = i >= 0 ? model.spans[i + 1] : undefined;
      if (nxt && !marks.some(m => m.id === nxt.id) && f > model.spans[i].from + model.spans[i].count * 0.55 && !document.querySelector('[data-stream-tail]')) {
        const page = targetAt(model, Math.min(1, (nxt.from + 0.001) / Math.max(1, model.total - 1)));
        if (page) follow(page);
      }
    }
    return true;
  };
  /** Aim the book at the place `f` of the way down the bar, never past the end of what is painted. */
  const aimBook = (f: number) => {
    const y = pageScrollY();
    const a = scrollTopAim(live.current.model, readingSpine(), f, readingLine(y) - y);
    const host = bookScrollEl() ?? document.scrollingElement;
    aimExact.current = !a || a.exact;
    bookWant.current = a == null ? null : host ? Math.min(a.top, Math.max(0, host.scrollHeight - host.clientHeight)) : a.top;
  };
  const aimBookRef = useRef(aimBook);
  aimBookRef.current = aimBook;
  const aimDragRef = useRef(aimDrag);
  aimDragRef.current = aimDrag;
  // A section landing, or more of one painting, moves the page rules. Aim the book again from the new
  // rules at once, even if the finger is still: left alone, the glide goes on toward the old aim
  // and the text lurches when the new one is found. After letting go, the same finds the exact page.
  useLayoutEffect(() => onReadingMarks(() => {
    const d = drag.current;
    if (dragging.current && d?.moved) aimDragRef.current(d);
    else if (settling.current) aimBookRef.current(curF.current);
    else if (!landing.current) syncThumbRef.current();
  }), []);
  const stepDrag = (d: NonNullable<typeof drag.current>) => {
    if (d.raf) cancelAnimationFrame(d.raf);
    d.raf = 0;
    if (drag.current !== d || !aimDrag(d) || !d.target) return;
    pointAt(d.target.page, d.target.id);
    if (bookWant.current == null) follow(d.target);
  };
  const stepDragRef = useRef(stepDrag);
  stepDragRef.current = stepDrag;
  // Like any scroll bar, the book follows the thumb while it is held: at most once a frame, one jump
  // at a time, always to the latest page (a section not yet on the page loads first; see thumbChase).
  const chase = useRef<ReturnType<typeof createThumbChase> | null>(null);
  chase.current ??= createThumbChase({
    // While the thumb is held, the book's own glide carries it to the page (no scroll to the section).
    jump: (target, opts) => live.current.onJump(target, opts),
    latest: () => aimed.current,
    state: () => ({ held: dragging.current, glide: bookWant.current != null }),
  });
  const follow = (t: ScrubTarget) => chase.current!.follow(t);
  const onUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !dragging.current || d.id !== e.pointerId) return;
    // The last move may still be waiting for its frame: take it now, so the release lands where the finger did.
    if (d.raf) { cancelAnimationFrame(d.raf); d.raf = 0; aimDrag(d); }
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const target = d.moved && e.type !== 'pointercancel' ? d.target : null;
    landing.current = true; dragging.current = false; dragPart.current = null;
    if (bookWant.current != null) { settling.current = true; root.current?.classList.add('is-settle'); }
    root.current?.classList.remove('is-drag', 'is-box');
    try {
      if (target && bookWant.current == null) {
        pointAt(target.page, target.id);
        await follow(target);
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      } else if (target && !fractionCovered(live.current.model, readingSpine(), curF.current)) {
        // Let go ahead of what is loaded: the book is already gliding toward the edge of the painted
        // pages; finish loading the page and it carries on to the exact place.
        await follow(target);
      }
    } finally {
      landing.current = false;
      if (!settling.current) {
        setDragView(null);
      }
      api.current.hold();
    }
  };

  const shownPage = dragView?.page ?? page;
  const shownSection = dragView?.section ?? section;
  const curPart = partAt(rail, shownSection, shownPage);
  const span = curPart >= 0 ? rail.parts[curPart] : undefined;
  const ribbon = useMemo(() => buildRibbon(scrub, titles, outline), [scrub, titles, outline]);
  const narrowRibbon = useMemo(() => (strips?.length ? ribbonFromStrips(strips) : null), [strips]);
  const list = narrowRibbon ?? ribbon;
  const hasMarks = list.marks.length > 0;
  /** The headings placed along the bar (see barAtOrdinal), where the band slides between them. */
  const ribbonOnBar = useMemo(() => list.marks.map(m => ({ y: m.y, ord: barAtOrdinal(model, m.id, m.ord) ?? 0 })), [list, model]);
  useLayoutEffect(() => { ribbonRef.current = ribbonOnBar; }, [ribbonOnBar]);

  /** The rail's measured sizes (see the layout effect below). */
  const railSize = useRef<{ h: number; ch: number; els: HTMLElement[]; heights: number[]; fuzzW: number } | null>(null);
  const curPartRef = useRef(curPart);
  curPartRef.current = curPart;
  /** While the thumb is held, the part under it as the frame loop found it this frame: the blue and the
   *  titles answer the thumb in the same frame, without waiting on a React render. */
  const dragPart = useRef<number | null>(null);
  const aimRail = useCallback((wake = true) => {
    const m = railSize.current;
    if (!m) return;
    const { h, ch, els, heights, fuzzW } = m;
    const cp = dragging.current && dragPart.current != null ? dragPart.current : curPartRef.current;
    const centres = rail.parts.map(p => (p.top + p.height / 2) / 100 * h);
    const p = rail.parts[cp];
    const stripTop = p ? p.top / 100 * h : 0, stripBottom = p ? stripTop + Math.max(3, p.height / 100 * h) : 0;
    // With fitBand the blue is held to the strip and its title (placeFitted). Otherwise the highlight
    // claims its whole strip as well as its title: no neighbour may sit inside it.
    const fitted = fit.current && p && heights[cp] != null ? placeFitted(centres, heights, ch, cp, { top: stripTop, bottom: stripBottom }) : null;
    const tops = fitted?.tops ?? placeTitles(centres, heights, ch, cp, 8, p ? { top: stripTop, bottom: stripBottom } : undefined);
    // Where each title and the blue are heading. The frame loop moves them there, and moves the
    // titles round the thumb from where they are on the way, so the two motions are one.
    const blue: [number, number] | null = fitted?.band ?? (p && heights[cp] != null
      ? [Math.min(stripTop, tops[cp]), Math.max(stripBottom, tops[cp] + heights[cp])]
      : null);
    mapAim.current = { tops, heights, els, blue, fuzzW };
    if (wake) wakeTick.current();
  }, [rail]);

  // The names beside the map, and the blue over the part you are in. Measured and placed only when
  // the part, the rail or a size changes, never per scroll frame. A title rests centred on its
  // strip; crowded titles negotiate (placeTitles), and the highlighted one takes its strip's centre.
  // The blue spans that part's strip and its title, whichever reaches further. A long name still
  // wraps in the right third, the full height of the bar.
  useLayoutEffect(() => {
    const r = railEl.current, col = colEl.current;
    if (!r || !col) return;
    // Sizes are read only here: when the rail changes, the screen resizes, or a title rewraps (a new
    // text size or a narrower screen rewraps titles without resizing the column, and each title's
    // right edge must be its real height). Moving the highlight to another part reads nothing.
    const measure = () => {
      const els = Array.from(col.querySelectorAll<HTMLElement>(':scope > .pc-part'));
      railSize.current = { h: r.clientHeight, ch: col.clientHeight, els, heights: els.map(e => e.offsetHeight), fuzzW: washEl.current?.offsetWidth ?? 0 };
      aimRail();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    ro.observe(col);
    for (const e of Array.from(col.children)) ro.observe(e);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [rail, aimRail, bar, magnify, map]);
  useLayoutEffect(() => { aimRail(); }, [curPart, aimRail]);

  // Every heading has one fixed place and is always drawn: the list never changes as you scroll.
  // The names' heights are measured once per ribbon, width and type size (a long title wraps), the
  // list is laid out from them once (layoutRibbon: no name touches the next), and from then on only
  // the blue changes, by a class on one name. Nothing is read or re-placed while scrolling.
  const midH = useRef(0);
  // A long book has thousands of headings. The display's show, hide and hold change styles the whole
  // list inherits, and each section put on the page lays out beside it, so only the blocks of names
  // near the band are given boxes: the rest are `display: none` (their places are already fixed).
  const names = useRef<{ els: HTMLElement[]; key: string; here: number }>({ els: [], key: '', here: -1 });
  const blocks = useRef<{ els: HTMLElement[]; tops: number[]; bottoms: number[]; lo: number; hi: number }>({ els: [], tops: [], bottoms: [], lo: 0, hi: -1 });
  /** Give boxes to the names from a window above the band to a window below it, `top` px down the list. */
  const showNames = useCallback((top: number) => {
    const b = blocks.current;
    if (!b.tops.length) return;
    const view = midH.current;
    const [lo, hi] = nameBlocks(b.tops, b.bottoms, top - view, top + view * 2);
    if (lo === b.lo && hi === b.hi) return;
    for (let i = b.lo; i <= b.hi; i++) if (i < lo || i > hi) b.els[i].classList.add('far');
    for (let i = lo; i <= hi; i++) b.els[i].classList.remove('far');
    b.lo = lo; b.hi = hi;
  }, []);
  /** The list's offset as last followed, for windowing it again after the names are measured. */
  const loupeAt = useRef(0);
  /** Colour the heading the dot is under: two class writes, nothing measured. */
  const markHere = useCallback((at: number) => {
    const n = names.current;
    if (n.here === at) return;
    n.els[n.here]?.classList.remove('here');
    n.els[at]?.classList.add('here');
    n.here = at;
  }, []);
  useLayoutEffect(() => {
    const body = bodyEl.current;
    if (!body) return;
    const els = Array.from(body.querySelectorAll<HTMLElement>('.pc-name'));
    names.current = { els, key: '', here: -1 };
    const groups = Array.from(body.querySelectorAll<HTMLElement>('.pc-block'));
    blocks.current = { els: groups, tops: [], bottoms: [], lo: 0, hi: -1 };
    const ruler = body.querySelector<HTMLElement>('.pc-ruler');
    const measure = () => {
      if (!body.clientWidth) return; // not laid out yet: the observer calls again when it is
      const key = `${body.clientWidth}|${getComputedStyle(body).fontSize}|${els.length}`;
      const n = names.current;
      if (n.key === key) return;
      n.key = key;
      // Every name needs its box to be measured.
      for (const g of groups) g.classList.remove('far');
      const heights = els.map(e => e.offsetHeight);
      const lay = layoutRibbon(list.marks, heights);
      els.forEach((e, i) => { e.style.top = lay.tops[i].toFixed(1) + 'px'; });
      body.style.height = lay.height + 'px';
      if (ruler) ruler.style.height = lay.height + 'px';
      // The band slides along the same places the names now sit at.
      setRibbonPlaces(ribbonOnBar, lay.ys);
      const b = blocks.current;
      b.tops = groups.map((_, k) => lay.tops[k * NAME_BLOCK]);
      b.bottoms = groups.map((_, k) => { const last = Math.min(els.length, (k + 1) * NAME_BLOCK) - 1; return lay.tops[last] + heights[last]; });
      b.lo = 0; b.hi = groups.length - 1;
      showNames(loupeAt.current);
      wakeTick.current();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(body);
    // A web font arriving rewraps the names without resizing the list: lay out again.
    let gone = false;
    document.fonts?.ready.then(() => { if (!gone) { names.current.key = ''; measure(); } }).catch(() => {});
    return () => { gone = true; ro.disconnect(); };
  }, [list, ribbonOnBar, magnify, showNames]);

  // The magnifier's window height, and whether the list overflows it, follow resizes only.
  useLayoutEffect(() => {
    const mid = midEl.current, el = loupeEl.current;
    if (!mid || !el) return;
    const measure = () => {
      midH.current = mid.clientHeight;
      mid.classList.toggle('overflows', el.offsetHeight > midH.current + 1);
      wakeTick.current();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(mid);
    ro.observe(el);
    return () => ro.disconnect();
  }, [list, magnify]);

  // The heading you are under stays in the centre of the band, and rests against the end only at
  // the top or bottom of the book. It glides there, and the book glides by the same constant while
  // the handle is held, so a pixelly thumb does not step either one. A finger on the text is left
  // alone: writing its scroll would cut the coast short. The header names the section under the
  // thumb, which can be ahead of the text still gliding into place.
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-book-part]');
    if (el && shownSection && headTitles[shownSection]) el.textContent = headTitles[shownSection];
  }, [shownSection, headTitles]);
  useEffect(() => {
    let raf = 0, last = 0, bookY = 0, drawnLoupe = '', bookOn = false, here = -1, wasShown = false;
    let press = 0, grabOff = 0, curY: number[] = [], curBlue: [number, number] | null = null, drawn: string[] = [], drawnBlue = '', drawnScale = '', placedFor: unknown = null;
    let host: HTMLElement | null = null, hereFor = '', lastWrite = 0, settleMs = 0;
    /** The list's offset, followed in two smooth stages (followSmooth) so a fast drag glides instead of juddering. */
    const loupe = { mid: 0, out: 0 };
    const phone = window.matchMedia?.('(max-width: 719px)');
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    // The loop runs only while something is moving or showing, and stops itself once all is still.
    const tick = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(50, now - last) : 16;
      // The list follows real time even across a slow frame (a section painting on a slow phone), so it
      // is where it should be when the next frame lands instead of falling behind and then rushing.
      const loupeDt = last ? Math.min(250, now - last) : 16;
      last = now;
      const reduce = !!motion?.matches;
      // A finger move waiting for this frame is taken first, so the thumb, the book and the map all
      // answer the same finger position in the same frame.
      if (drag.current?.raf) stepDragRef.current(drag.current);
      // The part under the held thumb, its blue strip and the titles' places, from this frame's thumb.
      const held = dragging.current ? drag.current?.target ?? null : null;
      if (held) {
        const cp = partAt(rail, held.id, held.page);
        if (cp !== dragPart.current) { dragPart.current = cp; aimRail(false); }
        const hb = hereBandEl.current, sp = cp >= 0 ? rail.parts[cp] : undefined;
        if (hb && sp && String(cp) !== hereFor) { hereFor = String(cp); hb.style.top = sp.top + '%'; hb.style.height = sp.height + '%'; }
      } else hereFor = '';
      // Long sections arriving as slices are served the section under the thumb first, and more at a time
      // while the thumb is held (see streamQueue).
      const heldNow = dragging.current || settling.current;
      streamQueue().held(heldNow);
      if (!heldNow) streamQueue().focus(null);
      const shown = !!root.current?.classList.contains('is-on') || heldNow;
      const mid = midEl.current, el = loupeEl.current;
      if (shown && mid && el && hasMarks) {
        const y = pageScrollY();
        const resting = !!drag.current?.box && !drag.current.moved;
        const f = (dragging.current && !resting) || settling.current
          ? curF.current
          : (fractionAtLine(model, readingSpine(), readingLine(y)) ?? curF.current);
        // Along the bar, not by printed page number: continuous across every page and section boundary.
        const ord = barAtFraction(model, f);
        const at = ribbonHere(ribbonOnBar, ord);
        if (at !== here) { here = at; markHere(at); }
        // The dot stays at the window's centre. The list slides under it between one heading and the
        // next in step with the reading place (ribbonFocus), so it moves faster through a short
        // subsection and slower through a long one, and is never held back at either end.
        const focus = ribbonFocus(ribbonOnBar, ord);
        const aim = loupeCentre(focus, midH.current);
        // Appear already centred. Glide only while it stays up, so opening it does not sweep the book.
        // Same overall lag as the book's glide (GLIDE_MS), but its speed changes smoothly, so finger
        // moves arriving out of step with frames, or a bend in pace at a heading, do not step the list.
        // Under a finger on the list itself it goes exactly where the finger puts it, with no lag.
        const loupeY = !wasShown || reduce || !!drag.current?.box ? followAt(loupe, aim) : followSmooth(loupe, aim, loupeDt, GLIDE_MS);
        wasShown = true;
        // Written only when it changes: a still list costs no style work while the band is up.
        loupeAt.current = loupeY;
        showNames(loupeY);
        const lt = `translate3d(0,${(-loupeY).toFixed(1)}px,0)`;
        if (lt !== drawnLoupe) { el.style.transform = lt; drawnLoupe = lt; }
      } else { wasShown = false; drawnLoupe = ''; }
      if ((dragging.current || settling.current) && bookWant.current != null) {
        if (!bookOn || !host?.isConnected) host = bookScrollEl() ?? (document.scrollingElement as HTMLElement | null);
        if (host) {
          if (!bookOn) { bookY = host.scrollTop; bookOn = true; settleMs = 0; }
          // Something else moved the book since the last write (a section put in above, the browser
          // keeping the page in view, the end of the book shrinking): carry on from where it is now,
          // or the next write puts it back and the text jumps.
          else if (Math.abs(host.scrollTop - lastWrite) > 2) bookY = host.scrollTop;
          bookY = reduce ? bookWant.current : glideToward(bookY, bookWant.current, dt, GLIDE_MS);
          if (Math.abs(host.scrollTop - bookY) > 0.4) host.scrollTop = bookY;
          lastWrite = bookY;
          if (settling.current && !dragging.current) settleMs += dt;
          // Done once at the exact place; if the page never arrives, give up after a few seconds.
          if (settling.current && !dragging.current && ((bookY === bookWant.current && aimExact.current) || settleMs > 6000)) {
            settling.current = false;
            root.current?.classList.remove('is-settle');
            bookWant.current = null;
            bookOn = false;
            setDragView(null);
          }
        }
      } else bookOn = false;
      // The edge titles, the blue and the thumb, in one motion. Each title glides to its place (it only
      // changes when the highlight moves among crowded titles, or on a resize), and on a phone, while
      // the bar is held, slides left out of the way of the reader's thumb from wherever it is at that
      // instant: its right edge, top corner to bottom corner, stays outside the thumb (thumbClearance).
      // A title moving past a still thumb is pushed exactly as a thumb moving past a still title would
      // push it. One transform per title, written only when it changes; nothing is read from the page.
      const rootEl = root.current;
      const mapOn = !!rootEl && (rootEl.classList.contains('is-drag') || rootEl.classList.contains('is-on'));
      const aim = mapAim.current;
      const glide = mapOn && !reduce;
      if (placedFor !== aim.els[0] || curY.length !== aim.tops.length) {
        // New titles: start where they belong, without flying in.
        placedFor = aim.els[0];
        curY = aim.tops.slice();
        curBlue = aim.blue;
        drawn = [];
      }
      let moving = false;
      for (let i = 0; i < aim.tops.length; i++) {
        const to = aim.tops[i];
        let y = glide ? glideToward(curY[i] ?? to, to, dt, 190) : to;
        if (Math.abs(y - to) < 0.1) y = to; else moving = true;
        curY[i] = y;
      }
      // The blue is wherever the part under the thumb is, the same frame, with no glide: the highlight
      // travels with the scroll bar instead of easing after it.
      curBlue = aim.blue;
      // The thumb is there in full the moment it is pressed, so the titles are already out of its way
      // as the fuzz appears. Letting go eases the titles back while the fuzz fades.
      const wantPress = dragging.current && !drag.current?.box && !!phone?.matches ? 1 : 0;
      if (wantPress === 1) press = 1;
      press = glide ? glideToward(press, wantPress, dt, 160) : wantPress;
      if (Math.abs(press - wantPress) < 0.002) press = wantPress;
      const d = drag.current;
      if (d) grabOff = d.grab;
      // The finger, in the map's frame. The map fills the track, so this is the point on the thumb
      // that was taken hold of, measured from the top of the bar (kept after letting go, so the
      // titles settle back from where the finger was).
      const finger = thumbOffset(curF.current, trackPx.current, THUMB_H) + grabOff;
      let peak = 0;
      for (let i = 0; i < aim.els.length; i++) {
        const y = curY[i];
        const push = press > 0 ? press * thumbClearance(y, y + aim.heights[i], finger, THUMB_PAD.radius, THUMB_PAD.reach) : 0;
        if (push > peak) peak = push;
        const tf = 'translate3d(' + (push > 0.05 ? -push : 0).toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
        if (tf !== drawn[i]) { aim.els[i].style.transform = tf; drawn[i] = tf; }
      }
      const blueEl0 = blueEl.current, wash = washEl.current;
      const bt = curBlue ? 'translate3d(0,' + curBlue[0].toFixed(1) + 'px,0) scaleY(' + ((curBlue[1] - curBlue[0]) / 100).toFixed(4) + ')' : 'scaleY(0)';
      if (blueEl0 && bt !== drawnBlue) { blueEl0.style.transform = bt; drawnBlue = bt; }
      // The fuzz, with the blue on it, widens by the farthest push, so pushed titles stay on paper.
      const sc = peak > 0.05 && aim.fuzzW > 0 ? (1 + peak / aim.fuzzW).toFixed(4) + ' 1' : '';
      if (sc !== drawnScale) {
        if (wash) wash.style.scale = sc;
        if (blueEl0) blueEl0.style.scale = sc;
        drawnScale = sc;
      }
      if (shown || mapOn || bookOn || moving || press !== 0) raf = requestAnimationFrame(tick);
    };
    wakeTick.current = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); raf = 0; wakeTick.current = () => {}; };
  }, [model, ribbon, ribbonOnBar, rail, aimRail, markHere, showNames, hasMarks]);

  // The magnifier's list, built once per ribbon. A page, a heading or a drag re-rendering the display
  // then leaves its hundreds of names alone; their places and highlight are written directly.
  const loupeList = useMemo(() => (list.marks.length > 0 ? (
    <div className="pd-loupe" ref={loupeEl}>
      <div className="pc-body" ref={bodyEl} style={{ height: list.height }}>
        <div className="pc-ruler" style={{ top: 0, height: list.height }} />
        {Array.from({ length: Math.ceil(list.marks.length / NAME_BLOCK) }, (_, k) => (
          <div key={`g${k}`} className="pc-block">
            {list.marks.slice(k * NAME_BLOCK, (k + 1) * NAME_BLOCK).map((m, i) => (
              <div key={`n${i}`} className={`pc-name l${m.l}`} style={{ top: m.y - 8 }}>
                <span className="pc-name-t">{m.t}</span><span className="pc-num">{written.current ? written.current(m.p) : m.p}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  ) : null), [list]);
  // The edge titles and strips, built once per rail and highlighted part.
  const bands = useMemo(() => rail.parts.map((p, i) => (
    <div key={p.key || 'front'} className={`pc-band${i % 2 ? ' alt' : ''}${i === curPart ? ' on' : ''}`}
      style={{ top: `${p.top}%`, height: `${p.height}%` }} />
  )), [rail, curPart]);
  const partNames = useMemo(() => rail.parts.map((p, i) => (
    <div key={p.key || 'front'} className={`pc-part${i === curPart ? ' on' : ''}`}>{p.name.toLowerCase()}</div>
  )), [rail, curPart]);

  return (
    <div ref={root} className="pdx" aria-hidden="true">
      {magnify && (
      <div className="pd" onPointerDown={onBoxDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onBoxWheel}>
        <div className="pd-veil-x"><div className="pd-veil" /></div>
        <div className="pd-in">
          <div className="pd-mid" ref={midEl}>
            {loupeList}
            {list.marks.length > 0 && <div className="pc-now" />}
          </div>
          <div className="pd-num">{shownPage ? (formatPage ? formatPage(shownPage) : shownPage) : ' '}</div>
        </div>
      </div>
      )}
      {bar && map && <div className="pc-wash" ref={washEl} />}
      {bar && (
      <div className="pd-track" ref={track}>
        {map && (
        <div className="pc">
          <div className="pc-map" ref={railEl} style={{ top: 0, bottom: 0 }}>
            <div className="pc-blue" ref={blueEl} />
            {bands}
            {span && <div className="pc-here-band" ref={hereBandEl} style={{ top: `${span.top}%`, height: `${span.height}%` }} />}
          </div>
          <div className="pc-col" ref={colEl} style={{ top: 0, bottom: 0 }}>
            {partNames}
          </div>
        </div>
        )}
        <div className="pd-thumb" ref={thumb} style={{ width: THUMB_W, height: THUMB_H }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      </div>
      )}
    </div>
  );
}
