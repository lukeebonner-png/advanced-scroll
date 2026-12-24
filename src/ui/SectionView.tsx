/** One unit of text (see lib/adapter): a run of the document's sections that begins on a new page.
 *  Everything is rendered as text nodes, never as HTML. A page mark stands where each new page begins. */
import { Fragment, memo, type ReactNode } from 'react';
import { pageBreaks, type Unit } from '../lib/adapter';
import type { Block, Section } from '../engine/schema';

/** The KJV and ASV mark supplied words with [brackets]; they print as italics. */
const rich = (x: string): ReactNode => (x.includes('[') ? x.split(/\[([^\][]*)\]/).map((part, i) => (i % 2 ? <i key={i}>{part}</i> : part)) : x);

/** italic, bold and small-capital stretches, as the source page set them */
function spans(x: string, s: NonNullable<Block['s']>): ReactNode {
  const out: ReactNode[] = [];
  let at = 0;
  s.forEach(([a, b, style], i) => {
    if (a < at) return;
    let t: ReactNode = x.slice(a, b);
    if (style & 4) t = <span className="sc">{t}</span>;
    if (style & 1) t = <i>{t}</i>;
    if (style & 2) t = <b>{t}</b>;
    out.push(x.slice(at, a), <Fragment key={i}>{t}</Fragment>);
    at = b;
  });
  out.push(x.slice(at));
  return out;
}

/** Only the PDF parser sets these; every other document gets no class from them. */
function setting(b: Block): string {
  return [
    b.a === 'c' && 'al-c', b.a === 'r' && 'al-r', b.z && (b.z < 0 ? 'zs' : `z${b.z}`), b.c && 'sc', b.w && 'spaced',
    b.t && 'tight', b.fi && 'first-in', b.x.includes('\n') && 'br', b.r && (b.r.length <= 5 ? 'split folio' : 'split'),
  ].filter(Boolean).join(' ');
}

function block(b: Block, key: string): ReactNode {
  const style = b.i ? { marginLeft: `${b.i * 1.1}em` } : undefined;
  const set = [b.k === 'h' && b.l !== undefined && 'set', setting(b)].filter(Boolean).join(' ');
  const body = b.s ? spans(b.x, b.s) : b.k === 'v' ? rich(b.x) : b.x;
  const text = b.r ? <><span>{body}</span><span className={b.rc ? 'flush sc' : 'flush'}>{b.r}</span></> : body;
  if (b.k === 'h') return <h4 key={key} className={set || undefined} style={style}>{text}</h4>;
  if (b.k === 'v') return <p key={key} className={set ? `v ${set}` : 'v'} style={style}><sup>{b.n}</sup>{text}</p>;
  return <p key={key} className={set ? `${b.k} ${set}` : b.k} style={style}>{text}</p>;
}

const rule = (page: number, label: (p: number) => string) => (
  <div key={`p${page}`} className="pg" data-page={page}><span className="pg-n">{label(page)}</span></div>
);

export const UnitView = memo(function UnitView({ unit, sections, starts, pageCount, verses, label }: {
  unit: Unit; sections: Section[]; starts: number[]; pageCount: number; verses: boolean; label(page: number): string;
}) {
  const breaks = pageBreaks(
    sections.map(s => s.blocks.map(b => b.x.length)),
    sections.map((_, k) => starts[unit.from + k]),
    sections.map((_, k) => starts[unit.from + k + 1] ?? pageCount),
    unit,
  );
  return (
    <section className={`book${verses ? ' verses' : ''}`} id={`sec-${unit.id}`}>
      {rule(unit.start, label)}
      {sections.map((s, k) => {
        const Tag = s.level <= 1 ? 'h2' : 'h3';
        const out: ReactNode[] = [];
        // a page that begins with this section begins above its heading, as does the source's own running head
        let lead = 0;
        while (s.blocks[lead]?.f) lead++;
        const put = (b: Block, i: number) => {
          if (i && breaks[k][i]) out.push(rule(breaks[k][i], label));
          out.push(block(b, `b${i}`));
        };
        if (breaks[k][0]) out.push(rule(breaks[k][0], label));
        s.blocks.slice(0, lead).forEach(put);
        if (s.heading && !s.quiet) out.push(<Tag key="h">{s.heading}</Tag>);
        s.blocks.slice(lead).forEach((b, i) => put(b, lead + i));
        return <div key={s.id + k}>{out}</div>;
      })}
    </section>
  );
});
