import { useEffect, useState } from 'react';
import type { DocumentSource } from '../engine/schema';
import { openDocument } from '../lib/documents';
import { Reader } from './Reader';

export function DocumentReader({ id, toolbar }: { id: string; toolbar?: React.ReactNode }) {
  const [state, setState] = useState<{ id: string; source?: DocumentSource; error?: string }>({ id });
  useEffect(() => {
    let live = true;
    openDocument(id).then(source => live && setState({ id, source }), e => live && setState({ id, error: (e as Error).message }));
    return () => { live = false; };
  }, [id]);
  if (state.id === id && state.error) return <p className="error pad" role="alert">{state.error} <a href="#/upload">Upload a file</a></p>;
  if (state.id !== id || !state.source) return <p className="loading pad">Opening…</p>;
  return <Reader key={id} source={state.source} toolbar={toolbar} />;
}
