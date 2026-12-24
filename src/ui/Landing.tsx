import { useState } from 'react';
import { DEFAULT_PREVIEW, PREVIEWS, previewLabel } from '../lib/documents';
import { useStandalone } from '../lib/install';
import { ShareButton } from './ShareButton';

export function Landing() {
  const [doc, setDoc] = useState<string>(DEFAULT_PREVIEW);
  const installed = useStandalone();
  return (
    <main className="landing">
      <section className="hero">
        <h1>Advanced Scroll</h1>
        <p className="lede">Scroll large files in one stroke, or walk them heading by heading.</p>
      </section>
      <form className="tile chooser" onSubmit={e => { e.preventDefault(); location.hash = `#/read/${doc}`; }}>
        <label htmlFor="preview-doc">Document</label>
        <select id="preview-doc" value={doc} onChange={e => setDoc(e.target.value)}>
          {PREVIEWS.map(p => <option key={p.id} value={p.id}>{previewLabel(p)}</option>)}
        </select>
        <button type="submit" className="btn solid">Preview</button>
      </form>
      <p className="actions">
        <a className="btn" href="#/upload">Upload your file</a>
        <a className="btn" href="#/settings">Settings</a>
        {!installed && <a className="btn" href="#/install">Install</a>}
      </p>
      <section className="trio">
        <div><h2>No models, no server, open source</h2><p>Indexes come from the document’s own structure by fixed rules. Your files never leave your browser. No AI is used. Code available on GitHub for easy integration into your own projects. Accepts PDF, EPUB, DOCX, TXT, MD, HTML, JSON, and URL <a href="#/url-limits" className="inline-link">(limits apply)</a>.</p></div>
      </section>
      <ShareButton />
      <p className="license-line"><a href="#/license">MIT License · Copyright © 2026 Luke Bonner</a></p>
    </main>
  );
}
