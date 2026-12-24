/** HTML: the browser's own DOMParser, which runs no scripts and loads nothing. Only text is kept.
 *  Sections come from h1–h3; h4–h6 become sub-headings. */
import type { RawDocument, RawSection } from '../engine/assemble';
import type { Block, Level } from '../engine/schema';

const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'nav', 'head', 'iframe', 'object', 'form', 'button', 'select', 'img', 'video', 'audio', 'canvas']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'body', 'header', 'footer', 'aside', 'ul', 'ol', 'li', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'blockquote', 'pre', 'dl', 'dt', 'dd', 'figure', 'figcaption', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

export function htmlSections(root: Element): RawSection[] {
  const sections: RawSection[] = [];
  let cur: RawSection = { blocks: [] }, buf = '', kind: Block['k'] = 'p';
  const flush = () => {
    const x = buf.replace(/\s+/g, ' ').trim();
    if (x) cur.blocks.push({ k: kind, x: kind === 'li' ? `• ${x}` : x });
    buf = '';
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) { buf += node.textContent ?? ''; return; }
    if (node.nodeType !== 1) return;
    const el = node as Element, tag = el.localName.toLowerCase();
    if (SKIP.has(tag)) return;
    const h = /^h([1-6])$/.exec(tag);
    if (h) {
      flush();
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      const depth = Number(h[1]);
      if (depth <= 3) {
        if (cur.blocks.length || cur.heading) sections.push(cur);
        cur = { heading: text, level: depth as Level, blocks: [] };
      } else cur.blocks.push({ k: 'h', x: text });
      return;
    }
    if (tag === 'pre') {
      flush();
      for (const line of (el.textContent ?? '').split('\n')) cur.blocks.push({ k: 'pre', x: line });
      return;
    }
    if (tag === 'tr') {
      flush();
      const x = Array.from(el.children).map(c => (c.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ');
      if (x) cur.blocks.push({ k: 'row', x });
      return;
    }
    const block = BLOCK.has(tag), was = kind;
    if (block) { flush(); if (tag === 'li') kind = 'li'; }
    el.childNodes.forEach(walk);
    if (block) { flush(); kind = was; }
  };
  walk(root);
  flush();
  if (cur.blocks.length || cur.heading) sections.push(cur);
  return sections;
}

export function parseHtml(html: string, fallbackTitle: string): RawDocument {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sections = htmlSections(doc.body);
  const title = doc.title.trim() || sections.find(s => s.level === 1)?.heading || fallbackTitle;
  return { title, source: 'HTML file', sections };
}
