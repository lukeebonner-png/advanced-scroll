/** The magnifying fuzz box: every heading and excerpt near the reading place, each with its page.
 *  The list glides with the scroll at its own, gentler speed (entries are spaced by importance, not
 *  by length), and a finger on it moves it 1:1 and takes the document with it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { followAt, followSmooth } from '../engine/glide';
import { buildRibbon, layoutRibbon, loupeCentre, ribbonFocus, ribbonHere, ribbonOrdinal, setRibbonPlaces, visibleRange } from '../engine/pageLoupe';
import type { SubsectionEntry } from '../engine/schema';
import type { Place } from './place';

interface Props {
  place: Place;
  entries: SubsectionEntry[];
  pageCount: number;
  visible: boolean;
  labelAt(pos: number): string;
  onJump(pos: number): void;
  onHold(held: boolean): void;
  onWheelThrough(dy: number): void;
}

const SIZE = 16, LINE = 19;

function useBoxSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function Magnifier({ place, entries, pageCount, visible, labelAt, onJump, onHold, onWheelThrough }: Props) {
  const [mid, size] = useBoxSize();
  const list = useRef<HTMLDivElement>(null), num = useRef<HTMLDivElement>(null);
  const [fonts, setFonts] = useState(0);
  useEffect(() => { void document.fonts?.ready.then(() => setFonts(1)); }, []);

  // one fixed place for every entry, from its measured (at most two-line) height
  const ribbon = useMemo(() => {
    const r = buildRibbon(entries, pageCount);
    const ctx = document.createElement('canvas').getContext('2d');
    const width = Math.max(120, size.w - 64);
    const heights = r.marks.map(m => {
      if (!ctx) return LINE;
      ctx.font = `${m.l <= 1 ? SIZE + 1 : SIZE}px "EB Garamond", serif`;
      return ctx.measureText(m.t).width * (m.l <= 1 ? 1.12 : 1) > width - m.l * 10 ? LINE * 2 : LINE;
    });
    const lay = layoutRibbon(r.marks, heights);
    setRibbonPlaces(r.marks, lay.ys);
    return { marks: r.marks, tops: lay.tops, heights };
  }, [entries, pageCount, size.w, fonts]);

  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [here, setHere] = useState(0);
  const follow = useRef({ mid: 0, out: 0 });
  const drag = useRef<{ id: number; startY: number; from: number; fromOrd: number; y: number; moved: boolean; index: number } | null>(null);

  useEffect(() => {
    if (!visible) return;
    let raf = 0, last = performance.now();
    followAt(follow.current, ribbonFocus(ribbon.marks, place.pos));
    const frame = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const d = drag.current;
      const pos = d?.moved ? ribbonOrdinal(ribbon.marks, d.y, d.from, d.fromOrd) : place.pos;
      const focus = d?.moved ? followAt(follow.current, d.y) : followSmooth(follow.current, ribbonFocus(ribbon.marks, place.pos), dt);
      const top = loupeCentre(focus, size.h);
      if (list.current) list.current.style.transform = `translate3d(0,${(-top).toFixed(1)}px,0)`;
      if (num.current) num.current.textContent = labelAt(Math.min(pageCount - 0.001, pos));
      const [a, b] = visibleRange(ribbon.tops, top - size.h, top + size.h * 2);
      setRange(r => (r[0] === a && r[1] === b ? r : [a, b]));
      setHere(ribbonHere(ribbon.marks, pos + 0.01));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [visible, ribbon, size.h, place, pageCount, labelAt]);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = follow.current.out;
    const index = Number((e.target as HTMLElement).closest<HTMLElement>('[data-mark]')?.dataset.mark ?? -1);
    drag.current = { id: e.pointerId, startY: e.clientY, from, fromOrd: place.pos, y: from, moved: false, index };
    onHold(true);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientY - d.startY) < 4) return;
    d.moved = true;
    const marks = ribbon.marks;
    d.y = Math.min(marks[marks.length - 1]?.y ?? 0, Math.max(marks[0]?.y ?? 0, d.from - (e.clientY - d.startY)));
    onJump(Math.min(pageCount - 0.001, ribbonOrdinal(marks, d.y, d.from, d.fromOrd)));
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved && d.index >= 0 && e.type === 'pointerup') onJump(ribbon.marks[d.index].ord + 1e-4);
    onHold(false);
  };

  return (
    <div className={`loupe${visible ? ' is-on' : ''}`} data-testid="magnifier-box" aria-hidden={!visible}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerEnter={e => { if (e.pointerType === 'mouse') onHold(true); }}
      onPointerLeave={e => { if (e.pointerType === 'mouse' && !drag.current) onHold(false); }}
      onWheel={e => onWheelThrough(e.deltaY * (e.deltaMode === 1 ? 16 : 1))}>
      <div className="loupe-mid" ref={mid}>
        <div className="loupe-list" ref={list}>
          {ribbon.marks.slice(range[0], range[1]).map((m, k) => {
            const i = range[0] + k;
            return (
              <div key={i} data-mark={i} className={`mark l${m.l}${i === here ? ' here' : ''}`} style={{ top: ribbon.tops[i], height: ribbon.heights[i] }}>
                <span className="mark-t">{m.t}</span>
                <span className="mark-p">{m.p}</span>
              </div>
            );
          })}
        </div>
        <div className="loupe-now" />
      </div>
      <div className="loupe-num" ref={num} />
    </div>
  );
}
