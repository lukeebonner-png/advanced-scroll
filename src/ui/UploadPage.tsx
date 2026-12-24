import { useState } from 'react';
import { setUploaded } from '../lib/documents';
import type { DocumentSource } from '../engine/schema';
import { ACCEPT, parseFile } from '../parsers';
import { CORS_ERROR, fileFromUrl, URL_NOTE } from '../lib/urlFile';
import { TopBar } from './TopBar';

const FORMATS = [
  ['.txt', 'Headings found by rule; other stretches labelled by the longest paragraph’s opening sentence'],
  ['.pdf', 'Printed page labels kept; bookmarks used when present'],
  ['.md, .markdown', '#, ## and ### headings'],
  ['.epub', 'Reading order, contents list and headings'],
  ['.html, .htm', 'h1 to h6 headings'],
  ['.docx', 'Heading 1 to 3 styles'],
  ['.json', 'Advanced Scroll native schema, loaded as it stands'],
];

const count = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

export function UploadPage() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ source: DocumentSource; ms: number; name: string } | null>(null);
  const [over, setOver] = useState(false);
  const [link, setLink] = useState('');

  async function take(file: File | undefined) {
    if (!file) return;
    setError(''); setDone(null); setBusy(`Reading ${file.name}…`);
    const t = performance.now();
    try {
      const source = await parseFile(file, (a, b) => setBusy(`Reading ${file.name}: page ${a} of ${b}`));
      setUploaded(source);
      setDone({ source, ms: Math.round(performance.now() - t), name: file.name });
    } catch (e) {
      setError((e as Error).message || 'That file could not be read.');
    } finally {
      setBusy('');
    }
  }

  async function loadLink() {
    if (busy) return;
    setError(''); setDone(null); setBusy('Loading from the link…');
    try {
      const file = await fileFromUrl(link);
      setBusy('');
      await take(file);
    } catch (e) {
      setError((e as Error).message || 'That link could not be loaded.');
      setBusy('');
    }
  }

  return (
    <>
    <TopBar title="Your own file" back="#/" />
    <main className="sheet">
      <h1>Read your own file</h1>
      <p className="badge">Parsed locally in your browser — files never leave your device.</p>
      <label className={`drop${over ? ' over' : ''}`}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
        <strong>Drop a file here, or choose one</strong>
        <span>.txt · .pdf · .md / .markdown · .epub · .html / .htm · .docx · .json</span>
        <input type="file" accept={ACCEPT} disabled={!!busy} onChange={e => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      <form className="url-load" onSubmit={e => { e.preventDefault(); void loadLink(); }}>
        <label htmlFor="file-url">Or load from a link</label>
        <div className="url-row">
          <input id="file-url" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            placeholder="https://example.com/file.pdf" value={link} disabled={!!busy}
            onChange={e => setLink(e.target.value)} aria-describedby="file-url-note" />
          <button type="submit" className="btn solid" disabled={!!busy}>Load</button>
        </div>
        <p className="url-note" id="file-url-note">{URL_NOTE} <a href="#/url-limits" className="inline-link">Learn more</a></p>
      </form>
      {busy && <p className="loading" role="status">{busy}</p>}
      {error && <p className="error" role="alert">{error}{error === CORS_ERROR && <> <a href="#/url-limits" className="inline-link">Learn more</a></>}</p>}
      {done && (
        <div className="summary" role="status">
          <h2>{done.source.manifest.title}</h2>
          <p>{count(done.source.manifest.pageCount, 'page')} · {count(done.source.manifest.wordCount, 'word')} · {count(done.source.subsectionIndex.length, 'subsection')} · parsed in {done.ms.toLocaleString('en-US')} ms</p>
          <p><a className="btn solid" href="#/read/upload">Open in reader</a></p>
        </div>
      )}
      <h2>Formats</h2>
      <table><tbody>{FORMATS.map(([f, how]) => <tr key={f}><th scope="row">{f}</th><td>{how}</td></tr>)}</tbody></table>
      <p className="small">Not in v1: scanned or image-only PDFs (they need OCR), legacy .doc, RTF, ODT and LaTeX.</p>
      <h2>Native JSON</h2>
      <p>One object with <code>manifest</code>, <code>scrollMap</code> (one entry per section), <code>subsectionIndex</code> and <code>sections</code>. Places are fractions of the whole: <code>ratio × pageCount</code> is a page.</p>
      <p><a className="button" href="sample.json" download="advanced-scroll-sample.json">Download sample .json</a></p>
    </main>
    </>
  );
}
