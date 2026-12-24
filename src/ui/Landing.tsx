import { useState } from 'react';
import { PREVIEWS } from '../lib/documents';
import { DocumentReader } from './DocumentReader';

export function Landing() {
  const [doc, setDoc] = useState<string>(PREVIEWS[0].id);
  return (
    <main className="landing">
      <section className="hero">
        <h1>Advanced Scroll</h1>
        <p className="lede">A variable-speed scroll bar and a magnifying fuzz box for very long documents. Cross four thousand pages in one stroke, or walk them heading by heading.</p>
        <p className="actions">
          <a className="button primary" href={`#/read/${doc}`}>Open full-screen reader</a>
          <a className="button" href="#/upload">Read your own file</a>
          <a className="button" href="#/settings">Settings</a>
        </p>
      </section>
      <div className="tabs" role="tablist" aria-label="Preview documents">
        {PREVIEWS.map(p => (
          <button key={p.id} role="tab" aria-selected={p.id === doc} onClick={() => setDoc(p.id)}>{p.short}</button>
        ))}
      </div>
      <div className="preview"><DocumentReader id={doc} /></div>
      <p className="hint">Drag the handle on the right edge. Scroll quickly, or press Magnify, to raise the fuzz box, then drag its list.</p>
      <section className="trio">
        <div><h2>Scroll bar fuzz box</h2><p>One handle spans every page. Hold it and the document’s divisions appear beside it, with a live page number.</p></div>
        <div><h2>Magnifying fuzz box</h2><p>Headings and excerpts near your place, each with its page. It moves at reading pace, and a finger on it moves the document.</p></div>
        <div><h2>No models, no server</h2><p>Indexes come from the document’s own structure by fixed rules. Your files are parsed in your browser and never leave it.</p></div>
      </section>
    </main>
  );
}
