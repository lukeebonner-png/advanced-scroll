/** The contents drawer, from the same subsection index as the magnifier. A list longer than
 *  TOC_ADVANCED_SCROLL_MIN_VIEWPORTS screens gets the advanced scroll bar and magnifier itself
 *  (see TocAdvanced); a shorter one stays the plain drawer below. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SubsectionEntry } from '../engine/schema';
import { tocHeadings, tocNeedsAdvancedScroll } from '../lib/tocScroll';
import { useSettings } from '../lib/settings';
import { TocAdvanced } from './TocAdvanced';

const LIMIT = 600;

export function Contents({ entries, pos, pageCount, onPick, onClose, onAdvanced }: { entries: SubsectionEntry[]; pos: number; pageCount: number; onPick(pos: number): void; onClose(): void; onAdvanced?(on: boolean): void }) {
  const [query, setQuery] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const settings = useSettings();
  /** null until the plain list has been measured; then whether it is long enough for advanced scroll. */
  const [long, setLong] = useState<boolean | null>(null);
  const headings = useMemo(() => tocHeadings(entries), [entries]);
  const here = useMemo(() => {
    let at = 0;
    while (at + 1 < headings.length && headings[at + 1].ratio * pageCount <= pos + 0.01) at++;
    return at;
  }, [headings, pos, pageCount]);
  const q = query.trim().toLowerCase();
  const found = q ? headings.filter(e => e.label.toLowerCase().includes(q)) : headings;
  const from = q ? 0 : Math.max(0, here - LIMIT / 3);
  const shown = found.slice(from, from + LIMIT);
  const canAdvance = !!onAdvanced && settings.scrollbar;
  // Measure the plain list once it is drawn. The 600-row window is already far longer than the
  // threshold whenever the whole list is, so measuring what is drawn decides the whole list.
  useLayoutEffect(() => {
    if (long !== null || q || !canAdvance) return;
    const ul = list.current;
    if (ul) setLong(tocNeedsAdvancedScroll(ul.scrollHeight, ul.clientHeight));
  }, [long, q, canAdvance, shown]);
  const advanced = canAdvance && long === true;
  useLayoutEffect(() => { onAdvanced?.(advanced); }, [advanced, onAdvanced]);
  useEffect(() => () => onAdvanced?.(false), [onAdvanced]);
  useEffect(() => { if (!advanced) list.current?.querySelector('.here')?.scrollIntoView({ block: 'center' }); }, [advanced]);
  if (advanced) return <TocAdvanced headings={headings} here={here} pageCount={pageCount} query={query} setQuery={setQuery} onPick={onPick} onClose={onClose} />;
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
