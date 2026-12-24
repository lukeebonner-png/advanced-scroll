/** HTML: the browser's own DOMParser, which runs no scripts and loads nothing. Only text and the
 *  bold, italic and small-capital stretches are kept. Sections come from the document's own h1–h6;
 *  pages that style headings by hand are read from their bold or large type instead. */
import type { RawDocument } from '../engine/assemble';
import { parseText } from './txt';
import { fontRules, inheritedFont, ownFont, type FontRules } from './cssFonts';
import { dominantFont, tally, type FontTally } from '../lib/fontNames';
import { BOLD, BREAK, ITALIC, Rich, SMALL_CAPS, promoteHandMade, stripGutenberg, structured, toSections, type Item } from './structure';

const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'nav', 'head', 'iframe', 'object', 'form', 'button', 'select', 'input', 'textarea', 'video', 'audio', 'canvas', 'dialog', 'menu']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'body', 'header', 'footer', 'aside', 'ul', 'ol', 'li', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'caption', 'blockquote', 'pre', 'dl', 'dt', 'dd', 'figure', 'figcaption', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'address', 'center']);
const CHROME_ROLE = /^(navigation|banner|contentinfo|search|menu|menubar|dialog|doc-pagebreak|doc-toc)$/;
const CHROME_NAME = /(^|[-_ ])(sidebar|breadcrumbs?|cookie|menu|navbar|toolbar|skip|pager|share|social|advert|ads?)($|[-_ ])/i;
/** Headings over editorial notes and tables of analysis: apparatus about the text, not places in it. */
const APPARATUS = /(^|[-_ ])(foot|end)?(note|notes|analysis)($|[-_ ])/i;
/** Project Gutenberg's own header and licence blocks. */
const BOILERPLATE = /(^|\s)pg-boilerplate(\s|$)/;
const PAGE_MARK = /(^|[-_ ])(pagenum|pageno|page-number|x-ebookmaker-pageno)($|[-_ ])/i;

interface Look { bold?: boolean; italic?: boolean; sc?: boolean; size?: number; hidden?: boolean }
export type ClassLooks = Map<string, Look>;

function sizeOf(v: string): number | undefined {
  const word = ({ small: 0.89, medium: 1, large: 1.2, 'x-large': 1.5, 'xx-large': 2 } as Record<string, number>)[v];
  if (word) return word;
  const m = /^([\d.]+)(px|pt|em|rem|%)$/.exec(v);
  if (!m) return undefined;
  return Number(m[1]) / ({ px: 16, pt: 12, em: 1, rem: 1, '%': 100 } as Record<string, number>)[m[2]];
}

function declarations(css: string): Look {
  const out: Look = {};
  for (const part of css.split(';')) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const k = part.slice(0, at).trim().toLowerCase(), v = part.slice(at + 1).replace(/!important/i, '').trim().toLowerCase();
    if (k === 'font-weight') out.bold = v === 'bold' || v === 'bolder' || Number(v) >= 600;
    else if (k === 'font-style') out.italic = v === 'italic' || v === 'oblique';
    else if (k === 'font-variant' || k === 'font-variant-caps') out.sc = v.includes('small-caps');
    else if (k === 'font-size') out.size = sizeOf(v);
    else if (k === 'display' && v === 'none') out.hidden = true;
  }
  return out;
}

/** The plain class rules of a style sheet; enough to see which classes mark headings. */
export function classLooks(css: string, into: ClassLooks = new Map()): ClassLooks {
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const look = declarations(rule[2]);
    if (!Object.keys(look).length) continue;
    for (const sel of rule[1].split(',')) {
      const m = /^\s*(?:[a-z][a-z0-9]*)?\.([\w-]+)\s*$/i.exec(sel);
      if (m) into.set(m[1], { ...into.get(m[1]), ...look });
    }
  }
  return into;
}

function lookOf(el: Element, classes: ClassLooks): Look {
  let look: Look = {};
  for (const c of (el.getAttribute('class') ?? '').split(/\s+/)) {
    if (/^(smcap|small-?caps)$/i.test(c)) look.sc = true;
    if (classes.has(c)) look = { ...look, ...classes.get(c) };
  }
  const style = el.getAttribute('style');
  if (style) look = { ...look, ...declarations(style) };
  const tag = el.localName;
  if (tag === 'b' || tag === 'strong') look.bold = true;
  if (tag === 'i' || tag === 'em' || tag === 'cite' || tag === 'var' || tag === 'dfn') look.italic = true;
  if (tag === 'big') look.size ??= 1.2;
  if (tag === 'font') look.size ??= [0.63, 0.82, 1, 1.13, 1.5, 2, 3][Number(el.getAttribute('size')) - 1];
  return look;
}

const squeeze = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const pageFurniture = (el: Element, tag: string) => (tag === 'header' || tag === 'footer') && !el.closest('article, main');

/** Page furniture and things a reader never sees. */
function chrome(el: Element, tag: string, look: Look, total: number, book = false): boolean {
  if (SKIP.has(tag) || look.hidden || el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return true;
  // a visible page number is part of the document (an empty anchor shows nothing)
  if (pageMark(el)) return !squeeze(el.textContent);
  if (CHROME_ROLE.test(el.getAttribute('role') ?? '')) return true;
  const name = `${el.getAttribute('class') ?? ''} ${el.id}`;
  if (tag === 'body' || tag === 'main' || tag === 'article' || /^h\d$/.test(tag)) return false;
  // a header or footer of the page itself, not of an article; never one holding the title or most of the text
  // (in a book file these are the book's own words, so they stay)
  const page = !book && pageFurniture(el, tag);
  const aside = tag === 'aside' || CHROME_NAME.test(name);
  if (!page && !aside) return false;
  return !el.querySelector('h1') && (el.textContent ?? '').length < total * (page ? 0.4 : 0.15);
}

/** The part of the page that says it is the content. */
function mainPart(body: Element): Element {
  const total = squeeze(body.textContent).length;
  for (const sel of ['main', '[role="main"]', 'article']) {
    const found = body.querySelectorAll(sel);
    if (found.length === 1 && squeeze(found[0].textContent).length >= total * 0.5) return found[0];
  }
  return body;
}

export interface Mark { label: string; depth: number }

/** A printed page number the source carries as text of its own. */
const pageMark = (el: Element) =>
  PAGE_MARK.test(`${el.getAttribute('class') ?? ''} ${el.id}`) || el.getAttribute('epub:type') === 'pagebreak' || el.getAttribute('role') === 'doc-pagebreak';

/** The blocks and headings under `root`. `marks` names element ids that a contents list points at
 *  (the empty string stands for the top), for chapters that carry no heading of their own.
 *  `book` (EPUB) keeps page headers and footers; `heads` remembers their headings across files. */
export function htmlItems(root: Element, classes: ClassLooks = new Map(), marks: Map<string, Mark> = new Map(), fonts?: { rules: FontRules; tally: FontTally }, book?: { heads: Set<string> }): Item[] {
  const items: Item[] = [];
  const total = (root.textContent ?? '').length;
  const rich = new Rich();
  let chars = 0, boldChars = 0, sizeSum = 0;
  let marker = '', kind: Item['k'] = 'p', indent = 0, lists = 0, breaks = 0;
  let pending: Mark | undefined = marks.get('');
  // inside a kept page header or footer
  let furniture: 'header' | 'footer' | undefined;
  const printed = (x: string): Item => ({ k: 'p', x, f: 1 });

  const emit = (it: Item) => {
    if (pending) {
      const a = norm(it.x), b = norm(pending.label);
      if (a && (a === b || (it.x.length <= 120 && a.length > 3 && b.includes(a)))) it = { k: 'p', x: it.x, h: pending.depth };
      else items.push({ k: 'p', x: pending.label, h: pending.depth });
      pending = undefined;
    }
    items.push(furniture && !it.h ? { ...it, f: 1 } : it);
  };
  const flush = () => {
    const { x, s } = rich.take();
    if (x) {
      const look = kind === 'p' ? { size: chars ? sizeSum / chars : 1, bold: chars > 0 && boldChars === chars } : undefined;
      emit({ k: kind, x: marker ? `${marker} ${x}` : x, ...(s ? { s: marker ? s.map(([a, b, v]) => [a + marker.length + 1, b + marker.length + 1, v] as [number, number, number]) : s } : {}), ...(indent ? { i: Math.min(3, indent) } : {}), ...(look ? { look } : {}) });
      marker = '';
    }
    chars = boldChars = sizeSum = breaks = 0;
  };

  /** A heading's words: without page numbers or captions, and the picture's words if it is only one.
   *  The words left out of the name are gathered in `apart`, to be printed beside it. */
  const headingText = (el: Element, apart: string[]): string => {
    let out = '', alt = '';
    const walk = (node: Node) => {
      if (node.nodeType === 3) { out += node.textContent ?? ''; return; }
      if (node.nodeType !== 1) return;
      const e = node as Element, tag = e.localName;
      const name = e.getAttribute('class') ?? '';
      if (tag === 'img') { alt ||= e.getAttribute('alt') ?? ''; return; }
      if (SKIP.has(tag)) return;
      if (pageMark(e) || /caption/i.test(name) || tag === 'figcaption') { const t = squeeze(e.textContent); if (t) apart.push(t); return; }
      if (tag === 'br') out += ' ';
      e.childNodes.forEach(walk);
    };
    el.childNodes.forEach(walk);
    return squeeze(out) || squeeze(alt);
  };

  const walk = (node: Node, style: number, size: number, bold: boolean, font?: string) => {
    if (node.nodeType === 3) {
      const text = node.textContent ?? '';
      const n = text.replace(/\s+/g, '').length;
      if (n) { chars += n; sizeSum += n * size; if (bold) boldChars += n; breaks = 0; }
      if (fonts) tally(fonts.tally, font, text);
      rich.push(text, style);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element, tag = el.localName.toLowerCase();
    const look = lookOf(el, classes);
    if (chrome(el, tag, look, total, !!book) || BOILERPLATE.test(el.getAttribute('class') ?? '')) return;
    if (pageMark(el)) {
      const text = squeeze(el.textContent);
      // at the start of a block it stands on its own line, so it cannot become part of a heading's name
      if (rich.blank) { flush(); items.push(printed(text)); } else rich.push(el.textContent ?? '', style);
      return;
    }
    if (book && !furniture && pageFurniture(el, tag) && !el.querySelector('h1') && (el.textContent ?? '').length < total * 0.4) {
      flush();
      furniture = tag as 'header' | 'footer';
      walk(el, style, size, bold);
      flush();
      furniture = undefined;
      return;
    }
    const mark = el.id ? marks.get(el.id) : undefined;
    if (mark) { flush(); pending = mark; }

    const h = /^h([1-6])$/.exec(tag);
    if (h) {
      flush();
      const apart: string[] = [];
      const x = headingText(el, apart);
      // an anchor inside the heading is this heading
      for (const inner of Array.from(el.querySelectorAll('[id]'))) if (marks.has(inner.id)) pending = undefined;
      const apparatus = APPARATUS.test(el.getAttribute('class') ?? '') || !!el.closest('aside, [role="doc-footnote"], [role="doc-endnotes"]');
      // a heading in a running foot, or a running head said again, is not another place
      const running = furniture === 'footer' || (furniture === 'header' && book!.heads.has(x));
      if (furniture === 'header') book!.heads.add(x);
      if (x && running) items.push(printed(x));
      else if (x) { pending = undefined; items.push({ k: 'p', x, h: Number(h[1]), ...(apparatus ? { q: 1 as const } : {}) }); }
      for (const t of apart) items.push(printed(t));
      return;
    }
    if (tag === 'br') {
      // two in a row part paragraphs; one keeps the line (verse, addresses)
      if (++breaks > 1) flush(); else rich.push(BREAK);
      return;
    }
    if (tag === 'img') {
      const alt = el.getAttribute('alt') ?? '';
      if (/^\p{L}$/u.test(alt)) rich.push(alt, style); // a drop capital set as a picture
      return;
    }
    if (tag === 'pre') {
      flush();
      for (const line of (el.textContent ?? '').replace(/\r/g, '').replace(/^\n|\n$/g, '').split('\n')) emit({ k: 'pre', x: line });
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(el.children);
      // a table used for layout is read as ordinary blocks
      if (!cells.some(c => c.querySelector('p, ul, ol, table, h1, h2, h3, h4, h5, h6') && squeeze(c.textContent).length > 200)) {
        flush();
        cells.forEach((c, n) => {
          if (!squeeze(c.textContent)) return;
          if (n) rich.push(' · ');
          if (fonts) tally(fonts.tally, ownFont(c, fonts.rules) ?? ownFont(el, fonts.rules) ?? font, c.textContent ?? '');
          inner(c, style | (c.localName === 'th' ? BOLD : 0));
        });
        kind = 'row';
        flush();
        kind = 'p';
        return;
      }
    }

    const mine = style | (look.bold ? BOLD : 0) | (look.italic ? ITALIC : 0) | (look.sc ? SMALL_CAPS : 0);
    const next = look.size ? size * look.size : size;
    const heavy = look.bold ?? bold;
    const block = BLOCK.has(tag), was = { kind, indent };
    if (block) flush();
    if (tag === 'ul' || tag === 'ol') lists++;
    if (tag === 'blockquote' || tag === 'dd') indent++;
    if (tag === 'li') {
      kind = 'li';
      indent = was.indent + Math.max(0, lists - 1);
      const parent = el.parentElement;
      marker = parent?.localName === 'ol' ? `${(Number(parent.getAttribute('start')) || 1) + Array.from(parent.children).indexOf(el)}.` : '•';
    }
    const face = fonts ? ownFont(el, fonts.rules) ?? font : undefined;
    el.childNodes.forEach(c => walk(c, mine, next, heavy, face));
    if (block) { flush(); kind = was.kind; indent = was.indent; }
    if (tag === 'li') { indent = was.indent; marker = ''; }
    if (tag === 'ul' || tag === 'ol') lists--;
  };

  /** A table cell's words, with their styling, on the row's line. */
  const inner = (node: Node, style: number) => {
    if (node.nodeType === 3) { rich.push(node.textContent ?? '', style); return; }
    if (node.nodeType !== 1) return;
    const el = node as Element, tag = el.localName.toLowerCase(), look = lookOf(el, classes);
    if (chrome(el, tag, look, total, !!book)) return;
    if (el.id && marks.has(el.id)) pending = marks.get(el.id);
    if (BLOCK.has(tag) || tag === 'br') rich.push(' ');
    el.childNodes.forEach(c => inner(c, style | (look.bold ? BOLD : 0) | (look.italic ? ITALIC : 0) | (look.sc ? SMALL_CAPS : 0)));
    if (BLOCK.has(tag)) rich.push(' ');
  };

  walk(root, 0, 1, false, fonts && inheritedFont(root, fonts.rules));
  flush();
  return items;
}

/** Sizes are read against the size most of the text is set in. */
export function relativeSizes(items: Item[]): Item[] {
  const weight = new Map<number, number>();
  for (const it of items) if (it.look) weight.set(Math.round(it.look.size * 20) / 20, (weight.get(Math.round(it.look.size * 20) / 20) ?? 0) + it.x.length);
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] || 1;
  return items.map(it => (it.look ? { ...it, look: { ...it.look, size: it.look.size / body } } : it));
}

export function parseHtml(html: string, fallbackTitle: string): RawDocument {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = doc.body;
  const title = doc.title.trim();

  // a page that is one preformatted text (statutes, RFCs) is read as plain text
  const pres = Array.from(body.querySelectorAll('pre'));
  const held = pres.reduce((n, p) => n + (p.textContent ?? '').length, 0);
  if (held > 2000 && held >= (body.textContent ?? '').length * 0.8) {
    const raw = parseText(pres.map(p => p.textContent ?? '').join('\n\n'), title || fallbackTitle);
    const rules = fontRules(Array.from(doc.querySelectorAll('style'), s => s.textContent ?? '').join('\n'));
    const fontFamily = pres[0] && (ownFont(pres[0], rules) ?? inheritedFont(pres[0], rules));
    return { ...raw, title: title || raw.title, source: 'HTML file', ...(fontFamily ? { fontFamily } : {}) };
  }

  const css = Array.from(doc.querySelectorAll('style'), s => s.textContent ?? '').join('\n');
  const classes = classLooks(css);
  const fonts = { rules: fontRules(css), tally: new Map() as FontTally };
  const items = promoteHandMade(relativeSizes(stripGutenberg(htmlItems(mainPart(body), classes, undefined, fonts))));
  const fontFamily = dominantFont(fonts.tally);
  const sections = toSections(items);
  const tops = items.filter(i => i.h === 1);
  return { title: title || (tops.length === 1 ? tops[0].x : fallbackTitle), source: 'HTML file', sections, ...structured(sections), ...(fontFamily ? { fontFamily } : {}) };
}
