// @vitest-environment jsdom
/** Page numbers, running heads and contents lines of a source are printed; they are never places. */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { assemble } from '../src/engine/assemble';
import { htmlItems } from '../src/parsers/html';
import { parseDocx } from '../src/parsers/docx';

const body = (html: string) => new DOMParser().parseFromString(html, 'text/html').body;
const words = 'The keeper records every vessel that arrives at the quay. '.repeat(12);

describe('html and epub page furniture', () => {
  it('keeps a printed page number at the start of a heading block out of its name', () => {
    const items = htmlItems(body(`<p><span class="pagenum">[Pg 9]</span><b>CHAPTER II</b></p><p>${words}</p>`));
    expect(items.slice(0, 2).map(i => [i.x, i.f ?? 0])).toEqual([['[Pg 9]', 1], ['CHAPTER II', 0]]);
  });
  it('keeps headers and footers of a book file, and does not list running ones twice', () => {
    const heads = new Set<string>();
    const file = `<header><h2>Tide Tables</h2></header><p>${words}${words}${words}</p><footer><p>Harbour Press</p><h3>Folio</h3></footer>`;
    const first = htmlItems(body(file), new Map(), new Map(), undefined, { heads });
    const second = htmlItems(body(file), new Map(), new Map(), undefined, { heads });
    expect(first.map(i => i.x)).toContain('Harbour Press');
    expect(first.filter(i => i.h).map(i => i.x)).toEqual(['Tide Tables']);
    expect(second.filter(i => i.h)).toEqual([]);
    expect(second.map(i => i.x)).toContain('Tide Tables');
    // a web page's own header and footer are left as before
    expect(htmlItems(body(file)).map(i => i.x)).not.toContain('Harbour Press');
  });
});

describe('docx contents table', () => {
  it('prints its lines without making places of them', async () => {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const p = (t: string, style = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}</w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
    const zip = new JSZip();
    zip.file('word/document.xml', `<w:document ${W}><w:body>${p('Keels 3', 't')}${p('Keels', 'h')}${p(words)}</w:body></w:document>`);
    zip.file('word/styles.xml', `<w:styles ${W}><w:style w:type="paragraph" w:styleId="h"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="t"><w:name w:val="toc 1"/></w:style></w:styles>`);
    const doc = assemble(await parseDocx(await zip.generateAsync({ type: 'arraybuffer' }), 'a'));
    const first = await doc.loadChunk('c0');
    expect(first.sections[0].blocks[0]).toMatchObject({ x: 'Keels 3', f: 1 });
    expect(doc.scrollMap).toHaveLength(1);
    expect(doc.subsectionIndex.map(e => e.label)).not.toContain('Keels 3');
  });
});
