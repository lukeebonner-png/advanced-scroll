import { getUploaded, PREVIEWS } from '../lib/documents';
import { DocumentReader } from './DocumentReader';

export function ReaderPage({ id }: { id: string }) {
  const uploaded = getUploaded();
  const toolbar = (
    <>
      <select aria-label="Document" value={id} onChange={e => { location.hash = `#/read/${e.target.value}`; }}>
        {PREVIEWS.map(p => <option key={p.id} value={p.id}>{p.short}</option>)}
        {(uploaded || id === 'upload') && <option value="upload">{uploaded?.manifest.title ?? 'Your file'}</option>}
      </select>
      <a href="#/">Home</a>
      <a href="#/settings">Settings</a>
    </>
  );
  return <main className="full"><DocumentReader id={id} toolbar={toolbar} /></main>;
}
