/** One section of text. Everything is rendered as text nodes, never as HTML. A rule with the page
 *  number marks where each new page begins. */
import { memo, type ReactNode } from 'react';
import type { Block, Section } from '../engine/schema';

/** The KJV and ASV mark supplied words with [brackets]; they print as italics. */
const rich = (x: string): ReactNode => (x.includes('[') ? x.split(/\[([^\][]*)\]/).map((part, i) => (i % 2 ? <i key={i}>{part}</i> : part)) : x);

function block(b: Block, key: number): ReactNode {
  const style = b.i ? { marginLeft: `${b.i * 1.1}em` } : undefined;
  if (b.k === 'h') return <h4 key={key}>{b.x}</h4>;
  if (b.k === 'v') return <p key={key} className="v"><sup>{b.n}</sup>{rich(b.x)}</p>;
  return <p key={key} className={b.k} style={style}>{b.x}</p>;
}

export const SectionView = memo(function SectionView({ section, index, start, end, verses, labelAt }: {
  section: Section; index: number; start: number; end: number; verses: boolean; labelAt(pos: number): string;
}) {
  const total = section.blocks.reduce((t, b) => t + b.x.length, 0) || 1;
  const out: ReactNode[] = [];
  let seen = 0;
  let page = Math.floor(start);
  const rule = (p: number) => <div key={`p${p}`} className="page-rule"><span>{labelAt(p)}</span></div>;
  section.blocks.forEach((b, i) => {
    const at = Math.floor(start + (seen / total) * Math.max(0, end - start));
    if (at > page) { page = at; out.push(rule(at)); }
    out.push(block(b, i));
    seen += b.x.length;
  });
  const Tag = section.level <= 1 ? 'h2' : 'h3';
  return (
    <section data-i={index} className={verses ? 'verses' : undefined}>
      {section.heading && <Tag>{section.heading}</Tag>}
      {out}
    </section>
  );
});
