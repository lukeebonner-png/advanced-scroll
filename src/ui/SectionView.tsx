/** One unit of text (see lib/adapter): a run of the document's sections that begins on a new page.
 *  Everything is rendered as text nodes, never as HTML. A page mark stands where each new page begins. */
import { memo, type ReactNode } from 'react';
import { pageBreaks, type Unit } from '../lib/adapter';
import type { Block, Section } from '../engine/schema';

/** The KJV and ASV mark supplied words with [brackets]; they print as italics. */
const rich = (x: string): ReactNode => (x.includes('[') ? x.split(/\[([^\][]*)\]/).map((part, i) => (i % 2 ? <i key={i}>{part}</i> : part)) : x);

function block(b: Block, key: string): ReactNode {
  const style = b.i ? { marginLeft: `${b.i * 1.1}em` } : undefined;
  if (b.k === 'h') return <h4 key={key}>{b.x}</h4>;
  if (b.k === 'v') return <p key={key} className="v"><sup>{b.n}</sup>{rich(b.x)}</p>;
  return <p key={key} className={b.k} style={style}>{b.x}</p>;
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
        if (s.heading) out.push(<Tag key="h">{s.heading}</Tag>);
        s.blocks.forEach((b, i) => {
          if (breaks[k][i]) out.push(rule(breaks[k][i], label));
          out.push(block(b, `b${i}`));
        });
        return <div key={s.id + k}>{out}</div>;
      })}
    </section>
  );
});
