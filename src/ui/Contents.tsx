/** The contents drawer, from the same subsection index as the magnifier. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubsectionEntry } from '../engine/schema';

const LIMIT = 600;

export function Contents({ entries, pos, pageCount, onPick, onClose }: { entries: SubsectionEntry[]; pos: number; pageCount: number; onPick(pos: number): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const headings = useMemo(() => {
    const h = entries.filter(e => e.level <= 2);
    return h.length >= 3 ? h : entries;
  }, [entries]);
  const here = useMemo(() => {
    let at = 0;
    while (at + 1 < headings.length && headings[at + 1].ratio * pageCount <= pos + 0.01) at++;
    return at;
  }, [headings, pos, pageCount]);
  const q = query.trim().toLowerCase();
  const found = q ? headings.filter(e => e.label.toLowerCase().includes(q)) : headings;
  const from = q ? 0 : Math.max(0, here - LIMIT / 3);
  const shown = found.slice(from, from + LIMIT);
  useEffect(() => { list.current?.querySelector('.here')?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <div className="drawer" role="dialog" aria-label="Contents" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="drawer-head">
        <input type="search" placeholder="Filter headings" aria-label="Filter headings" value={query} onChange={e => setQuery(e.target.value)} />
        <button onClick={onClose}>Close</button>
      </div>
      <ul ref={list}>
        {from > 0 && <li className="drawer-note">Earlier headings: use the filter.</li>}
        {shown.map((e, i) => (
          <li key={`${from + i}`}>
            <button className={`toc l${e.level}${!q && from + i === here ? ' here' : ''}`} onClick={() => onPick(e.ratio * pageCount + 1e-4)}>
              <span>{e.label}</span><span className="mark-p">{e.pageLabel}</span>
            </button>
          </li>
        ))}
        {from + LIMIT < found.length && <li className="drawer-note">{found.length - from - LIMIT} more: type to filter.</li>}
      </ul>
    </div>
  );
}
