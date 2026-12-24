#!/usr/bin/env node
// Builds the Moby-Dick preview with the app's own EPUB parser, the same code an upload runs through.
//   node scripts/build_moby.mjs        (downloads the EPUB into .source-cache/ if it is missing)
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const ROOT = new URL('..', import.meta.url).pathname;
const URL_EPUB = 'https://www.gutenberg.org/cache/epub/2701/pg2701.epub';
const source = ROOT + '.source-cache/pg2701.epub';
const out = ROOT + 'public/previews/moby-dick/';

if (!fs.existsSync(source)) {
  const r = await fetch(URL_EPUB);
  if (!r.ok) throw new Error(`${URL_EPUB}: ${r.status}`);
  fs.mkdirSync(ROOT + '.source-cache', { recursive: true });
  fs.writeFileSync(source, Buffer.from(await r.arrayBuffer()));
}

globalThis.DOMParser = new JSDOM('').window.DOMParser;
const vite = await createServer({ configFile: false, root: ROOT, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { parseEpub } = await vite.ssrLoadModule('/src/parsers/epub.ts');
  const { assemble } = await vite.ssrLoadModule('/src/engine/assemble.ts');
  const bytes = fs.readFileSync(source);
  const raw = await parseEpub(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), 'Moby-Dick');

  // The transcribers' note, printed after the contents list, is about the digital edition, not
  // Melville's book: leave it out, up to the next heading.
  const NOTE = /^(Original )?Transcriber[’']s Notes?:?$/i;
  let dropped = 0;
  const sections = raw.sections.map(s => {
    const at = s.blocks.findIndex(b => NOTE.test(b.x.trim()));
    if (at < 0) return s;
    const next = s.blocks.findIndex((b, i) => i > at && b.k === 'h');
    const end = next < 0 ? s.blocks.length : next;
    dropped += end - at;
    console.log('leaving out:', s.blocks.slice(at, end).map(b => b.x.slice(0, 60)));
    return { ...s, blocks: [...s.blocks.slice(0, at), ...s.blocks.slice(end)] };
  });
  if (!dropped) throw new Error('expected the transcriber’s note; check the source');

  const doc = assemble({
    ...raw, sections, title: 'Moby-Dick; or, The Whale', author: 'Herman Melville',
    source: 'Project Gutenberg eBook #2701', license: 'Public domain in the United States',
    pageLabeling: 'Virtual pages of about 350 words',
  }, 'moby-dick');
  const manifest = { ...doc.manifest, sourceUrl: 'https://www.gutenberg.org/ebooks/2701' };

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out + 'chunks', { recursive: true });
  const write = (name, value) => fs.writeFileSync(out + name, JSON.stringify(value));
  write('manifest.json', manifest);
  write('scroll-map.json', doc.scrollMap);
  write('subsection-index.json', doc.subsectionIndex);
  for (const c of manifest.chunks) write(c.path, await doc.loadChunk(c.id));
  console.log(`moby-dick ${manifest.pageCount} pages ${manifest.sectionCount} sections ${manifest.entryCount} entries`);
} finally {
  await vite.close();
}
