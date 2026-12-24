/** EPUB: the container names the package, the package gives the reading order, and the contents
 *  list (EPUB 3 nav or EPUB 2 NCX) names chapters that carry no heading of their own. */
import JSZip from 'jszip';
import type { RawDocument, RawSection } from '../engine/assemble';
import { htmlSections } from './html';

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const all = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function resolvePath(from: string, href: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const p of decodeURIComponent(href.split('#')[0]).split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

export async function parseEpub(data: ArrayBuffer, fallbackTitle: string): Promise<RawDocument> {
  const zip = await JSZip.loadAsync(data);
  const read = async (path: string) => zip.file(path)?.async('string');
  const container = await read('META-INF/container.xml');
  const opfPath = container && all(xml(container), 'rootfile')[0]?.getAttribute('full-path');
  const opfText = opfPath ? await read(opfPath) : undefined;
  if (!opfPath || !opfText) throw new Error('This EPUB has no readable package document.');
  const opf = xml(opfText);
  const items = new Map(all(opf, 'item').map(i => [i.getAttribute('id') ?? '', i]));

  const toc = new Map<string, string>();
  const nav = [...items.values()].find(i => (i.getAttribute('properties') ?? '').split(/\s+/).includes('nav'));
  const ncx = [...items.values()].find(i => i.getAttribute('media-type') === 'application/x-dtbncx+xml');
  const add = (path: string, label: string) => { if (label && !toc.has(path)) toc.set(path, label); };
  if (nav) {
    const path = resolvePath(opfPath, nav.getAttribute('href') ?? '');
    const text = await read(path);
    if (text) for (const a of Array.from(new DOMParser().parseFromString(text, 'text/html').querySelectorAll('nav a[href]'))) add(resolvePath(path, a.getAttribute('href')!), clean(a.textContent));
  }
  if (ncx) {
    const path = resolvePath(opfPath, ncx.getAttribute('href') ?? '');
    const text = await read(path);
    if (text) for (const p of all(xml(text), 'navPoint')) {
      const src = all(p, 'content')[0]?.getAttribute('src');
      if (src) add(resolvePath(path, src), clean(all(p, 'text')[0]?.textContent));
    }
  }

  const sections: RawSection[] = [];
  for (const ref of all(opf, 'itemref')) {
    const item = items.get(ref.getAttribute('idref') ?? '');
    if (!item || item === nav) continue;
    const path = resolvePath(opfPath, item.getAttribute('href') ?? '');
    const text = await read(path);
    if (!text) continue;
    const found = htmlSections(new DOMParser().parseFromString(text, 'text/html').body);
    const named = toc.get(path);
    if (named && found[0] && !found[0].heading) found[0] = { ...found[0], heading: named, level: 1 };
    sections.push(...found);
  }
  return {
    title: clean(all(opf, 'title')[0]?.textContent) || fallbackTitle,
    author: clean(all(opf, 'creator')[0]?.textContent) || undefined,
    source: 'EPUB file', sections,
  };
}
