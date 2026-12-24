import { useEffect, useState } from 'react';
import type { DocumentSource } from '../engine/schema';
import { openDocument } from '../lib/documents';
import { Reader } from './Reader';
import { TopBar } from './TopBar';

export function DocumentReader({ id, menu }: { id: string; menu?: (contents: () => void) => React.ReactNode }) {
  const [state, setState] = useState<{ id: string; source?: DocumentSource; error?: string }>({ id });
  useEffect(() => {
    let live = true;
    openDocument(id).then(source => live && setState({ id, source }), e => live && setState({ id, error: (e as Error).message }));
    return () => { live = false; };
  }, [id]);
  if (state.id === id && state.source) return <Reader key={id} docId={id} source={state.source} menu={menu} />;
  return (
    <>
      <TopBar title="Preview" back="#/" />
      <main className="wrap">
        {state.id === id && state.error
          ? <p className="error" role="alert">{state.error} <a href="#/upload">Upload a file</a></p>
          : <p className="loading">Opening…</p>}
      </main>
    </>
  );
}
