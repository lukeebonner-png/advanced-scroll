/** EPUB: the container names the package, the package gives the reading order, and each chapter's
 *  own headings give the structure. The contents list (EPUB 3 nav or EPUB 2 NCX) names the places
 *  that carry no heading of their own. */
import JSZip from 'jszip';
import type { RawDocument } from '../engine/assemble';
import { fontRules, type FontRules } from './cssFonts';
import { dominantFont, type FontTally } from '../lib/fontNames';
import { classLooks, htmlItems, relativeSizes, type ClassLooks, type Mark } from './html';
import { stripGutenberg, promoteHandMade, structured, toSections, type Item } from './structure';

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const all = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

export function resolvePath(from: string, href: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const p of decode(href.split('#')[0]).split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/** Contents entries by file, then by element id ('' is the top of the file). */
type Contents = Map<string, Map<string, Mark>>;

function addEntry(toc: Contents, from: string, href: string, label: string, depth: number) {
  if (!label) return;
  const path = href.startsWith('#') ? from : resolvePath(from, href);
  const id = decode(href.split('#')[1] ?? '');
  let file = toc.get(path);
  if (!file) toc.set(path, (file = new Map()));
  if (!file.has(id)) file.set(id, { label, depth: Math.min(6, depth) });
}

function readNav(toc: Contents, path: string, text: string) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const navs = Array.from(doc.querySelectorAll('nav'));
  const list = navs.find(n => n.getAttribute('epub:type') === 'toc') ?? navs.find(n => !n.getAttribute('epub:type'));
  for (const a of Array.from(list?.querySelectorAll('a[href]') ?? [])) {
    let depth = 0;
    for (let el = a.parentElement; el && el !== list; el = el.parentElement) if (el.localName === 'ol' || el.localName === 'ul') depth++;
    addEntry(toc, path, a.getAttribute('href')!, clean(a.textContent), Math.max(1, depth));
  }
}

function readNcx(toc: Contents, path: string, text: string) {
  for (const point of all(xml(text), 'navPoint')) {
    let depth = 1;
    for (let el = point.parentElement; el; el = el.parentElement) if (el.localName === 'navPoint') depth++;
    const src = all(point, 'content')[0]?.getAttribute('src');
    if (src) addEntry(toc, path, src, clean(all(point, 'text')[0]?.textContent), depth);
  }
}

export async function parseEpub(data: ArrayBuffer, fallbackTitle: string): Promise<RawDocument> {
  const zip = await JSZip.loadAsync(data).catch(() => { throw new Error('This EPUB could not be opened; it is not a readable zip file.'); });
  const read = async (path: string) => zip.file(path)?.async('string');
  const container = await read('META-INF/container.xml');
  const opfPath = container && all(xml(container), 'rootfile')[0]?.getAttribute('full-path');
  const opfText = opfPath ? await read(opfPath) : undefined;
  if (!opfPath || !opfText) throw new Error('This EPUB has no readable package document.');
  const opf = xml(opfText);
  const items = new Map(all(opf, 'item').map(i => [i.getAttribute('id') ?? '', i]));
  const hrefOf = (item: Element) => resolvePath(opfPath, item.getAttribute('href') ?? '');

  const toc: Contents = new Map();
  const nav = [...items.values()].find(i => (i.getAttribute('properties') ?? '').split(/\s+/).includes('nav'));
  const ncx = [...items.values()].find(i => i.getAttribute('media-type') === 'application/x-dtbncx+xml');
  if (nav) { const text = await read(hrefOf(nav)); if (text) readNav(toc, hrefOf(nav), text); }
  // the NCX is read only when there is no usable EPUB 3 list
  if (ncx && !toc.size) { const text = await read(hrefOf(ncx)); if (text) readNcx(toc, hrefOf(ncx), text); }

  const classes: ClassLooks = new Map();
  const rules: FontRules = new Map();
  const families: FontTally = new Map();
  for (const item of items.values()) {
    if (item.getAttribute('media-type') !== 'text/css') continue;
    const css = (await read(hrefOf(item))) ?? '';
    classLooks(css, classes);
    fontRules(css, rules);
  }

  const found: Item[] = [];
  const heads = new Set<string>();
  for (const ref of all(opf, 'itemref')) {
    const item = items.get(ref.getAttribute('idref') ?? '');
    if (!item || item === nav) continue;
    const path = hrefOf(item);
    const text = await read(path);
    if (!text) continue;
    // XHTML allows <a id="x"/>; the HTML parser would leave it open around what follows
    const html = text.replace(/<(a|span|div|p)\b([^<>]*?)\/>/g, '<$1$2></$1>');
    const page = new DOMParser().parseFromString(html, 'text/html');
    const own = fontRules(Array.from(page.querySelectorAll('style'), s => s.textContent ?? '').join('\n'), new Map(rules));
    for (const it of htmlItems(page.body, classes, toc.get(path), { rules: own, tally: families }, { heads })) found.push(it);
  }
  const sections = toSections(promoteHandMade(relativeSizes(stripGutenberg(found))));
  const fontFamily = dominantFont(families);
  return {
    ...(fontFamily ? { fontFamily } : {}),
    title: clean(all(opf, 'title')[0]?.textContent) || fallbackTitle,
    author: clean(all(opf, 'creator')[0]?.textContent) || undefined,
    source: 'EPUB file', sections, ...structured(sections),
  };
}
