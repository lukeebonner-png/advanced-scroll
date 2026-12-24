import { useEffect, useState } from 'react';
import { getUploaded, PREVIEWS, previewLabel } from '../lib/documents';
import { DocumentReader } from './DocumentReader';

/** The header's one extra control: contents, another document, Settings and Home. */
function Menu({ id, contents }: { id: string; contents: () => void }) {
  const [open, setOpen] = useState(false);
  const uploaded = getUploaded();
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('.menu')) setOpen(false); };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', away);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', away); };
  }, [open]);
  return (
    <span className="menu">
      <button type="button" className="menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
      </button>
      {open && (
        <div className="menu-panel">
          <button type="button" onClick={() => { setOpen(false); contents(); }}>Contents</button>
          <label>
            <span>Preview</span>
            <select aria-label="Document" value={id} onChange={e => { setOpen(false); location.hash = `#/read/${e.target.value}`; }}>
              {PREVIEWS.map(p => <option key={p.id} value={p.id}>{previewLabel(p)}</option>)}
              {(uploaded || id === 'upload') && <option value="upload">{uploaded?.manifest.title ?? 'Your file'}</option>}
            </select>
          </label>
          <a href="#/settings">Settings</a>
          <a href="#/">Home</a>
        </div>
      )}
    </span>
  );
}

export function ReaderPage({ id }: { id: string }) {
  return <DocumentReader id={id} menu={contents => <Menu id={id} contents={contents} />} />;
}
