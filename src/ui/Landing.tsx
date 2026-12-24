import { useEffect, useState } from 'react';
import { DEFAULT_PREVIEW, PREVIEWS, previewLabel } from '../lib/documents';
import { useStandalone } from '../lib/install';
import { listSaved, savedLabel, savedRoute, SAVED_PREFIX, type SavedMeta } from '../lib/saved';
import { ShareButton } from './ShareButton';

export function Landing() {
  const [doc, setDoc] = useState<string>(DEFAULT_PREVIEW);
  const [saved, setSaved] = useState<SavedMeta[]>([]);
  const installed = useStandalone();
  useEffect(() => {
    let live = true;
    listSaved().then(list => {
      if (!live) return;
      setSaved(list);
      setDoc(d => d.startsWith(SAVED_PREFIX) && !list.some(m => SAVED_PREFIX + m.id === d) ? DEFAULT_PREVIEW : d);
    });
    return () => { live = false; };
  }, []);
  return (
    <main className="landing">
      <section className="hero">
        <h1>Advanced Scroll</h1>
        <p className="lede">Scroll large files in one stroke, or walk them heading by heading.</p>
      </section>
      <form className="tile chooser" onSubmit={e => { e.preventDefault(); location.hash = doc.startsWith(SAVED_PREFIX) ? savedRoute(doc.slice(SAVED_PREFIX.length)) : `#/read/${doc}`; }}>
        <label htmlFor="preview-doc">Document</label>
        <select id="preview-doc" value={doc} onChange={e => setDoc(e.target.value)}>
          {saved.length > 0 && (
            <optgroup label="Your files">
              {saved.map(m => <option key={m.id} value={SAVED_PREFIX + m.id}>{savedLabel(m)}</option>)}
            </optgroup>
          )}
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
        <div><h2>No models, no server, open source</h2><p>Indexes come from the document’s own structure by fixed rules. Your files never leave your browser. No AI is used. Code available on GitHub for easy integration into your own projects.</p><p>Uploading your file accepts PDF, EPUB, DOCX, TXT, MD, HTML, JSON, and website URL <a href="#/url-limits" className="inline-pill-link">limits apply</a>.</p></div>
      </section>
      <ShareButton />
      <p className="license-line"><a href="#/license">MIT License · Copyright © 2026 Luke Bonner</a></p>
    </main>
  );
}
