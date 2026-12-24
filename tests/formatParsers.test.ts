// @vitest-environment jsdom
/** The non-PDF parsers, on small invented documents. */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { assemble } from '../src/engine/assemble';
import type { DocumentSource } from '../src/engine/schema';
import { parseFile } from '../src/parsers';

const prose = (n = 3) => Array.from({ length: n }, (_, i) => `This is invented sentence number ${i} about a quiet harbour and its boats.`).join(' ');
const open = (name: string, data: BlobPart) => parseFile(new File([data], name));
const sections = async (d: DocumentSource) => (await Promise.all(d.manifest.chunks.map(c => d.loadChunk(c.id)))).flatMap(c => c.sections);
const headings = async (d: DocumentSource) => (await sections(d)).filter(s => s.heading).map(s => [s.level, s.heading]);
const blocks = async (d: DocumentSource) => (await sections(d)).flatMap(s => s.blocks);
const quotes = (d: DocumentSource) => d.subsectionIndex.filter(e => e.label.endsWith('…')).length;

describe('quoted sentences are only a fallback', () => {
  it('labels every page of a flat wall of prose', async () => {
    const d = await open('wall.txt', Array(30).fill(prose(6)).join('\n\n'));
    expect(await headings(d)).toEqual([]);
    expect(quotes(d)).toBe(d.manifest.pageCount);
  });
  it('spaces quotes far apart once the document has headings', async () => {
    const chapter = (n: number) => `## Chapter ${n}\n\n${Array(90).fill(prose(6)).join('\n\n')}`;
    const d = await open('book.md', [1, 2, 3].map(chapter).join('\n\n'));
    expect(quotes(d)).toBeGreaterThan(0);
    expect(quotes(d)).toBeLessThan(d.manifest.pageCount / 4);
  });
  it('leaves an assembled document without a gap as before', () => {
    const d = assemble({ title: 't', source: 's', sections: [{ heading: 'One', blocks: Array(12).fill({ k: 'p', x: prose(8) }) }] });
    expect(d.subsectionIndex.length).toBeGreaterThanOrEqual(d.manifest.pageCount);
  });
});

describe('plain text', () => {
  it('reads named divisions, underlines and stacked headings', async () => {
    const d = await open('a.txt', ['TITLE IV', 'CHAPTER 2', 'Subchapter B', 'PART III', '§25A. Credits for boats', prose(), 'Mooring\n-------', prose()].join('\n\n'));
    expect((await headings(d)).map(h => h[1])).toEqual(['TITLE IV', 'CHAPTER 2', 'Subchapter B', 'PART III', '§25A. Credits for boats', 'Mooring']);
  });
  it('joins a series number with its title', async () => {
    const d = await open('a.txt', ['HARBOUR LETTER No. 1', 'On the Tide', prose(), 'HARBOUR LETTER No. 2', 'On the Wind', prose()].join('\n\n'));
    expect((await headings(d)).map(h => h[1])).toEqual(['HARBOUR LETTER No. 1 — On the Tide', 'HARBOUR LETTER No. 2 — On the Wind']);
  });
  it('does not take numbered sentences, years or a contents listing for headings', async () => {
    const list = Array.from({ length: 9 }, (_, i) => `Chapter ${i + 1}`);
    const d = await open('a.txt', [...list, prose(), '3 And the boats came home at dusk.', prose(), '1986 Charter', prose()].join('\n\n'));
    expect(await headings(d)).toEqual([]);
  });
  it('keeps verse lines, joins hard wraps and keeps underscores as italics', async () => {
    const wrapped = 'The harbour master kept a long account of every boat that came\nand went, and wrote it down each evening by the light of a\nsingle lamp, as _he_ had always done.';
    const verse = 'The tide goes out,\nThe gulls come in,\nThe day is done.';
    const [a, b] = await blocks(await open('a.txt', `${wrapped}\n\n${verse}`));
    expect(a.x).not.toContain('\n');
    expect(a.x.slice(...(a.s![0].slice(0, 2) as [number, number]))).toBe('he');
    expect(b.x).toBe('The tide goes out,\nThe gulls come in,\nThe day is done.');
  });
  it('keeps running headers and page marks in place, out of the outline', async () => {
    const page = (n: number) => `Harbour Code        June\n\n${prose()}\n\nSmith   [Page ${n}]\n`;
    const d = await open('a.txt', [1, 2, 3, 4, 5].map(page).join('\f'));
    const all = await blocks(d);
    expect(all.map(b => (b.f ? b.x : '-'))).toEqual([1, 2, 3, 4, 5].flatMap(n => ['Harbour Code        June', '-', `Smith   [Page ${n}]`]));
    expect(d.subsectionIndex.map(e => e.label).join(' ')).not.toMatch(/Harbour Code|Smith/);
    expect((await headings(d)).map(h => h[1]).join(' ')).not.toMatch(/Harbour Code|Smith/);
  });
  it('parts a sentence cut by a page where the page cut it', async () => {
    const all = await blocks(await open('a.txt', 'The keeper of the harbour shall\n\n- 4 -\n\nrecord every vessel that arrives.'));
    expect(all.map(b => [b.x, b.f ?? 0])).toEqual([['The keeper of the harbour shall', 0], ['- 4 -', 1], ['record every vessel that arrives.', 0]]);
  });
  it('reads one-verse-per-line text by chapter', async () => {
    const lines = [1, 2].flatMap(c => [1, 2, 3, 4, 5, 6].map(v => `ABC ${c}:${v} Invented verse ${v}.`)).join('\n');
    const d = await open('v.txt', lines);
    expect((await headings(d)).map(h => h[1])).toEqual(['ABC 1', 'ABC 2']);
    expect((await blocks(d))[0]).toMatchObject({ k: 'v', n: '1' });
  });
  it('reads Windows-1252 bytes', async () => {
    const d = await open('a.txt', new Uint8Array([0x93, 0x48, 0x69, 0x94, 0x20, 0x63, 0x61, 0x66, 0xe9]));
    expect((await blocks(d))[0].x).toBe('“Hi” café');
  });
});

describe('markdown', () => {
  const md = '---\ntitle: Harbour Notes\ndraft: true\n---\n\nTides\n=====\n\nA **bold** and *slanted* [link](http://x.test) with `a_b_c`.\n\n```sh\n# not a heading\n```\n\nWinds\n-----\n\n> quoted\n\n- one\n  - two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n### Gusts\n\ntext';
  it('reads both heading styles, skips front matter and code comments', async () => {
    const d = await open('n.md', md);
    expect(d.manifest.title).toBe('Harbour Notes');
    expect((await headings(d)).map(h => h[1])).toEqual(['Tides', 'Winds', 'Gusts']);
  });
  it('keeps inline styles and block shapes', async () => {
    const all = await blocks(await open('n.md', md));
    expect(all[0].x).toBe('A bold and slanted link with a_b_c.');
    expect(all[0].s).toEqual([[2, 6, 2], [11, 18, 1]]);
    expect(all.map(b => b.k)).toEqual(['p', 'pre', 'p', 'li', 'li', 'row', 'row', 'p']);
    expect(all[4]).toMatchObject({ x: '• two', i: 1 });
  });
});

describe('html', () => {
  it('skips page furniture and scripts and keeps styles', async () => {
    const html = `<title>Harbour</title><style>.sc{font-variant:small-caps}</style><body><nav>Menu</nav><header>Brand</header><main>
      <h1>Harbour</h1><p>An <em>old</em> <span class="sc">Port</span> <span class="pagenum">{9}</span><span style="display:none">secret</span></p>
      <h2>Boats<br><span class="caption">a picture</span></h2><p>${prose()}</p></main><footer>Foot</footer><script>alert(1)</script>`;
    const d = await open('p.html', html);
    const text = (await blocks(d)).map(b => b.x).join(' ');
    expect(text).not.toMatch(/Menu|Brand|Foot|alert|secret/);
    // the printed page number stays; so does the heading's caption, apart from the heading's name
    expect(text).toContain('Port {9}');
    expect((await blocks(d)).filter(b => b.f).map(b => b.x)).toEqual(['a picture']);
    expect((await headings(d)).map(h => h[1])).toEqual(['Harbour', 'Boats']);
    expect((await blocks(d))[0].s).toEqual([[3, 6, 1], [7, 11, 4]]);
  });
  it('reads hand-styled headings when there are no heading tags', async () => {
    const part = (t: string) => `<p><span style="font-size:20px;font-weight:bold">${t}</span></p><p>${prose()}</p><p>${prose()}</p>`;
    const d = await open('p.html', `<p style="font-size:30px;font-weight:bold">Rules</p>${part('Ropes')}${part('Anchors')}<p><b>Note:</b> mind the step.</p>`);
    expect(await headings(d)).toEqual([[1, 'Rules'], [2, 'Ropes'], [2, 'Anchors']]);
  });
  it('reads a preformatted page as plain text', async () => {
    const d = await open('p.html', `<pre>CHAPTER 1\n\n${Array(40).fill(prose()).join('\n\n')}\n\nCHAPTER 2\n\n${prose()}</pre>`);
    expect((await headings(d)).map(h => h[1])).toEqual(['CHAPTER 1', 'CHAPTER 2']);
  });
});

describe('epub', () => {
  const book = async (nav: boolean) => {
    const zip = new JSZip();
    zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="O/c.opf"/></rootfiles></container>');
    const toc = nav ? '<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>' : '<item id="ncx" href="t.ncx" media-type="application/x-dtbncx+xml"/>';
    zip.file('O/c.opf', `<package><metadata><title>Boats</title><creator>A. Nobody</creator></metadata><manifest>${toc}<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`);
    zip.file('O/nav.xhtml', '<nav epub:type="toc"><ol><li><a href="a.xhtml#one">The Keel</a></li><li><a href="a.xhtml#two">The Mast</a></li></ol></nav>');
    zip.file('O/t.ncx', '<ncx><navMap><navPoint><navLabel><text>The Keel</text></navLabel><content src="a.xhtml#one"/></navPoint><navPoint><navLabel><text>The Mast</text></navLabel><content src="a.xhtml#two"/></navPoint></navMap></ncx>');
    zip.file('O/a.xhtml', `<html><body><a id="one"/><p>${prose()}</p><div id="two"/><h2>The Mast</h2><p>${prose()}</p></body></html>`);
    return zip.generateAsync({ type: 'uint8array' });
  };
  it.each([[true], [false]])('takes places from the contents list, once each (nav %s)', async nav => {
    const d = await open('b.epub', await book(nav) as BlobPart);
    expect((await headings(d)).map(h => h[1])).toEqual(['The Keel', 'The Mast']);
    expect(d.manifest).toMatchObject({ title: 'Boats', author: 'A. Nobody' });
  });
});

describe('docx', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const run = (t: string, rPr = '') => `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`;
  const para = (runs: string, style = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}</w:pPr>${runs}</w:p>`;
  const file = async (body: string) => {
    const zip = new JSZip();
    zip.file('word/document.xml', `<w:document ${W}><w:body>${body}</w:body></w:document>`);
    zip.file('word/styles.xml', `<w:styles ${W}><w:style w:type="paragraph" w:styleId="h"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="o"><w:name w:val="Harbour Head"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style></w:styles>`);
    zip.file('word/header1.xml', `<w:hdr ${W}>${para(run('RUNNING HEADER'))}</w:hdr>`);
    zip.file('word/footnotes.xml', `<w:footnotes ${W}><w:footnote w:id="1">${para(run('A note.'))}</w:footnote></w:footnotes>`);
    return zip.generateAsync({ type: 'uint8array' }) as Promise<BlobPart>;
  };
  it('uses heading styles and outline levels, keeps styles, tables and footnotes', async () => {
    const body = para(run('Keels'), 'h') + para(run('Plain ') + run('bold', '<w:b/>') + run(' and ') + run('Caps', '<w:smallCaps/>') + '<w:r><w:footnoteReference w:id="1"/></w:r>')
      + para(run('Masts'), 'o') + '<w:tbl><w:tr><w:tc>' + para(run('Pine')) + '</w:tc><w:tc>' + para(run('Oak')) + '</w:tc></w:tr></w:tbl>';
    const d = await open('a.docx', await file(body));
    expect(await headings(d)).toEqual([[1, 'Keels'], [2, 'Masts']]);
    const all = await blocks(d);
    expect(all.map(b => [b.k, b.x])).toEqual([['p', 'Plain bold and Caps[1]'], ['note', '[1] A note.'], ['row', 'Pine · Oak']]);
    expect(all[0].s).toEqual([[6, 10, 2], [15, 19, 4]]);
  });
  it('reads bold and large type as headings when no styles are used', async () => {
    const part = (t: string) => para(run(t, '<w:b/><w:sz w:val="32"/>')) + para(run(prose())) + para(run(prose())) + para(run('Note: ', '<w:b/>') + run('mind the step.'));
    const d = await open('a.docx', await file(part('Ropes') + part('Anchors')));
    expect((await headings(d)).map(h => h[1])).toEqual(['Ropes', 'Anchors']);
  });
});

describe('json and errors', () => {
  it('says what is wrong', async () => {
    await expect(open('a.json', '{\n"a": 1,}')).rejects.toThrow(/Not valid JSON.*line 2/s);
    await expect(open('a.json', '{"title":"x"}')).rejects.toThrow(/native schema/);
    await expect(open('a.docx', 'nonsense')).rejects.toThrow(/Word file/);
    await expect(open('a.epub', 'nonsense')).rejects.toThrow(/zip/);
  });
});
