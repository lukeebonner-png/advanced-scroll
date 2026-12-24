/** The scroll bar fuzz box: a grabbable handle on the right edge with a live page indicator.
 *  While it is held, a soft map of the document's divisions shows beside it. The handle keeps every
 *  pixel of the bar, so a finger can land on a page in a document of thousands. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { followAt, followSmooth } from '../engine/glide';
import { fitParts, partAt, spreadLabels, thumbClearance, type RailPart } from '../engine/pageRail';
import { fractionAtOffset, fractionOfPos, posAtFraction, thumbOffset, thumbTopForPointer } from '../engine/pageScrub';
import type { Place } from './place';

const THUMB_W = 44;
const THUMB_H = 56;
const LABEL_EACH = 34;

interface Props {
  place: Place;
  parts: RailPart[];
  pageCount: number;
  labelAt(pos: number): string;
  onJump(pos: number): void;
  onHold(held: boolean): void;
}

export function ScrollBarFuzzBox({ place, parts, pageCount, labelAt, onJump, onHold }: Props) {
  const root = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null), thumb = useRef<HTMLDivElement>(null), bubble = useRef<HTMLDivElement>(null);
  const names = useRef<(HTMLDivElement | null)[]>([]);
  const drag = useRef<{ grab: number; y: number; startY: number; moved: boolean; raf: number; id: number } | null>(null);
  const [height, setHeight] = useState(0);
  const [held, setHeld] = useState(false);
  const [current, setCurrent] = useState(-1);
  const shown = parts.length > 1 ? fitParts(parts, height - THUMB_H, LABEL_EACH) : [];

  useLayoutEffect(() => {
    const el = track.current!;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    setHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let idle = 0, last = place.pos;
    const off = place.on(pos => {
      const el = track.current, th = thumb.current;
      if (!el || !th) return;
      const f = fractionOfPos(pos, pageCount);
      if (!drag.current) th.style.transform = `translateY(${thumbOffset(f, el.clientHeight, THUMB_H).toFixed(1)}px)`;
      if (bubble.current) bubble.current.textContent = labelAt(pos);
      setCurrent(partAt(parts, f));
      if (Math.abs(pos - last) < 0.01) return;
      last = pos;
      root.current?.classList.add('is-moving');
      clearTimeout(idle);
      idle = window.setTimeout(() => root.current?.classList.remove('is-moving'), 1200);
    });
    return () => { off(); clearTimeout(idle); };
  }, [place, parts, pageCount, labelAt, height]);

  // names sit at their division's place, kept clear of each other, and step aside for the finger
  const centres = shown.map(i => THUMB_H / 2 + parts[i].top * Math.max(0, height - THUMB_H) + 8);
  const tops = spreadLabels(centres, shown.map(() => LABEL_EACH - 6), height, 4);
  const nudge = (pointerY: number) => {
    const rect = track.current!.getBoundingClientRect();
    names.current.forEach(n => {
      if (!n) return;
      const top = n.offsetTop, push = thumbClearance(top, top + n.offsetHeight, pointerY - rect.top, 56, 40);
      n.style.transform = push ? `translateX(${-push.toFixed(1)}px)` : '';
    });
  };

  const follow = useRef({ mid: 0, out: 0 });
  const step = () => {
    const d = drag.current, el = track.current, th = thumb.current;
    if (!d || !el || !th) return;
    const rect = el.getBoundingClientRect();
    const top = thumbTopForPointer(d.y, rect.top, d.grab, rect.height, THUMB_H);
    th.style.transform = `translateY(${top.toFixed(1)}px)`;
    const want = posAtFraction(fractionAtOffset(top, rect.height, THUMB_H), pageCount);
    const before = follow.current.out;
    const pos = followSmooth(follow.current, want, 16);
    onJump(pos);
    if (bubble.current) bubble.current.textContent = labelAt(want);
    nudge(d.y);
    d.raf = Math.abs(pos - want) > 0.02 && pos !== before ? requestAnimationFrame(step) : 0;
  };

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { grab: e.clientY - e.currentTarget.getBoundingClientRect().top, y: e.clientY, startY: e.clientY, moved: false, raf: 0, id: e.pointerId };
    followAt(follow.current, place.pos);
    setHeld(true);
    onHold(true);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.y = e.clientY;
    if (!d.moved && Math.abs(d.y - d.startY) < 2) return; // a tap leaves the document where it is
    d.moved = true;
    if (!d.raf) d.raf = requestAnimationFrame(step);
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    cancelAnimationFrame(d.raf);
    const rect = track.current!.getBoundingClientRect();
    const top = thumbTopForPointer(d.y, rect.top, d.grab, rect.height, THUMB_H);
    drag.current = null;
    if (d.moved) onJump(posAtFraction(fractionAtOffset(top, rect.height, THUMB_H), pageCount));
    names.current.forEach(n => { if (n) n.style.transform = ''; });
    setHeld(false);
    onHold(false);
  };

  return (
    <div ref={root} className={`rail${held ? ' is-drag' : ''}`} data-testid="scrollbar-box">
      <div className="rail-wash" aria-hidden="true" />
      <div ref={track} className="rail-track">
        {shown.map((i, k) => (
          <div key={`${parts[i].key}:${i}`} ref={el => { names.current[k] = el; }} className={`rail-name${i === current ? ' on' : ''}`} style={{ top: tops[k] }} aria-hidden="true">
            {parts[i].name}
          </div>
        ))}
        <div ref={thumb} className="rail-thumb" style={{ width: THUMB_W, height: THUMB_H }}
          role="scrollbar" aria-label="Document position" aria-orientation="vertical"
          aria-valuemin={1} aria-valuemax={pageCount} aria-valuenow={Math.floor(place.pos) + 1} tabIndex={0}
          onKeyDown={e => {
            const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
            if (by) { e.preventDefault(); onJump(Math.max(0, Math.min(pageCount - 0.001, Math.floor(place.pos) + by + 0.001))); }
          }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div ref={bubble} className="rail-bubble" />
        </div>
      </div>
    </div>
  );
}
