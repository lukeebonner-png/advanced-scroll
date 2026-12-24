import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentSource } from '../engine/schema';
import { fetchPreviewIndex } from '../engine/source';
import { openDocument } from '../lib/documents';
import { isSavedId } from '../lib/saved';
import { buildModel, mapLines, rememberModel, unitAt } from '../lib/adapter';
import { savedPage } from '../lib/place';
import { PreviewProgress, yieldToPaint, formatBytes, type ProgressSnapshot } from '../lib/previewProgress';
import { Reader } from './Reader';
import { TopBar } from './TopBar';

/** Sources opened in this tab, so going back to a preview does not download it again. */
const opened = new Map<string, Promise<DocumentSource>>();


const narrowScreen = () => window.matchMedia?.('(max-width: 719px)').matches ?? false;

function ProgressPanel({ snap, onRetry }: { snap: ProgressSnapshot | null; onRetry: () => void }) {
  const s = snap ?? new PreviewProgress().snapshot();
  if (s.stage === 'error') {
    return (
      <div className="load-progress" data-testid="preview-progress">
        <p className="error" role="alert">{s.error} <a href="#/upload">Upload a file</a></p>
        <p className="load-actions"><button type="button" className="btn" onClick={onRetry}>Try again</button></p>
      </div>
    );
  }
  const total = s.totalBytes ?? s.indexBytes ?? null;
  const bytes = total != null
    ? formatBytes(Math.min(s.loadedBytes, total)) + ' of ' + formatBytes(total)
    : s.loadedBytes > 0 ? formatBytes(s.loadedBytes) + ' loaded' : '';
  const files = s.filesTotal != null ? s.filesDone + ' of ' + s.filesTotal + ' files' : '';
  const meta = [bytes, files].filter(Boolean).join(' · ');
  return (
    <div className="load-progress" data-testid="preview-progress">
      <p className="load-stage"><span data-testid="preview-stage">{s.label}</span><span className="load-pct" data-testid="preview-percent">{s.percent}%</span></p>
      <div className="load-track" role="progressbar" aria-label="Opening document" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.percent} aria-valuetext={s.percent + '%, ' + s.label}>
        <div className="load-fill" style={{ width: s.percent + '%' }} />
      </div>
      <p className="load-meta" data-testid="preview-bytes">{meta}</p>
    </div>
  );
}

export function DocumentReader({ id, menu }: { id: string; menu?: (contents: () => void) => React.ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ id: string; attempt: number; source?: DocumentSource; error?: string }>({ id, attempt });
  const [snap, setSnap] = useState<ProgressSnapshot | null>(null);
  const [ready, setReady] = useState(false);
  const progress = useRef<PreviewProgress | null>(null);

  useEffect(() => {
    let live = true;
    const p = new PreviewProgress();
    progress.current = p;
    setState({ id, attempt }); setSnap(p.snapshot()); setReady(false);
    const off = p.subscribe(s => { if (live) setSnap(s); });
    const fail = (e: unknown) => {
      if (!live) return;
      opened.delete(id);
      const message = (e as Error)?.message || 'Could not open this document.';
      p.fail(message);
      setState({ id, attempt, error: message });
    };
    void (async () => {
      try {
        const cached = opened.get(id);
        if (cached || isSavedId(id) || id === 'upload') {
          p.expectLocal();
          await yieldToPaint();
          const source = await (cached ?? openDocument(id));
          if (!cached) opened.set(id, Promise.resolve(source));
          p.localLoaded();
          const narrow = narrowScreen();
          await yieldToPaint();
          const lines = mapLines(window.innerHeight);
          rememberModel(source.scrollMap, narrow, lines, buildModel(source.scrollMap, source.subsectionIndex, source.manifest.pageCount, source.manifest.title, narrow, lines));
          p.builtModel();
          await yieldToPaint();
          if (live) setState({ id, attempt, source });
          return;
        }
        const job = (async () => {
          await yieldToPaint(); // let the bar at 0 paint before any work starts
          const prep = await fetchPreviewIndex(id, p);
          await yieldToPaint();
          const narrow = narrowScreen();
          const lines = mapLines(window.innerHeight);
          const model = buildModel(prep.scrollMap, prep.subsectionIndex, prep.manifest.pageCount, prep.manifest.title, narrow, lines);
          rememberModel(prep.scrollMap, narrow, lines, model);
          p.builtModel();
          await yieldToPaint();
          const { units } = model;
          const page = Math.min(prep.manifest.pageCount, savedPage(id));
          const i = unitAt(units, page);
          const lo = Math.max(0, i - 2), hi = Math.min(units.length - 1, i + 5);
          const ids = new Set<string>();
          for (let s = units[lo].from; s <= units[hi].to; s++) ids.add(prep.scrollMap[s].chunkId);
          p.expectChunks(Object.fromEntries([...ids].map(c => ['chunk:' + c, prep.sizes?.chunks[c] ?? null])));
          await Promise.all([...ids].map(c => prep.preload(c)));
          await yieldToPaint();
          return prep.source;
        })();
        opened.set(id, job);
        job.catch(() => opened.delete(id));
        const source = await job;
        if (live) setState({ id, attempt, source });
      } catch (e) { fail(e); }
    })();
    return () => { live = false; off(); };
  }, [id, attempt]);

  const onReady = useCallback((error?: string) => {
    const p = progress.current;
    if (error) {
      opened.delete(id);
      p?.fail(error);
      setState(s => ({ ...s, source: undefined, error }));
      return;
    }
    p?.paintedReader();
    setReady(true);
  }, [id]);

  const current = state.id === id && state.attempt === attempt;
  const source = current ? state.source : undefined;
  const error = current ? state.error : undefined;
  const done = current && ready && !error;
  const retry = () => { opened.delete(id); setAttempt(a => a + 1); };

  return (
    <>
      {source && <Reader key={id + ':' + attempt} docId={id} source={source} menu={menu} onReady={onReady} />}
      {!done && (
        <div className={'load-screen' + (source ? ' over-reader' : '')}>
          {!source && <TopBar title="Preview" back="#/" />}
          <main className="wrap">
            {source && !error
              ? <ProgressPanel snap={snap} onRetry={retry} />
              : error
                ? <ProgressPanel snap={{ ...(snap ?? new PreviewProgress().snapshot()), stage: 'error', error }} onRetry={retry} />
                : <ProgressPanel snap={snap} onRetry={retry} />}
          </main>
        </div>
      )}
    </>
  );
}
