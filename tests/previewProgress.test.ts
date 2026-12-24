/** The Preview loading bar's progress: real bytes, compression-safe totals, monotonic, honest errors. */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PreviewProgress, formatBytes } from '../src/lib/previewProgress';
import { PREVIEW_SIZES } from '../src/lib/previewSizes';

const CFR = PREVIEW_SIZES['cfr-title-26'];

function cfrStart() {
  const p = new PreviewProgress();
  p.expectIndex({ manifest: CFR.manifest, scrollMap: CFR.scrollMap, subsectionIndex: CFR.subsectionIndex }, 2 * 214323);
  return p;
}

describe('preview sizes', () => {
  it('match the shipped preview files byte for byte', () => {
    const root = join(__dirname, '..', 'public', 'previews');
    const docs = readdirSync(root).sort();
    expect(Object.keys(PREVIEW_SIZES).sort()).toEqual(docs);
    for (const d of docs) {
      const s = PREVIEW_SIZES[d];
      expect(s.manifest).toBe(statSync(join(root, d, 'manifest.json')).size);
      expect(s.scrollMap).toBe(statSync(join(root, d, 'scroll-map.json')).size);
      expect(s.subsectionIndex).toBe(statSync(join(root, d, 'subsection-index.json')).size);
      const m = JSON.parse(readFileSync(join(root, d, 'manifest.json'), 'utf8')) as { chunks: { id: string; path: string }[] };
      expect(Object.keys(s.chunks).sort()).toEqual(m.chunks.map(c => c.id).sort());
      for (const c of m.chunks) expect(s.chunks[c.id]).toBe(statSync(join(root, d, c.path)).size);
    }
  });
});

describe('PreviewProgress', () => {
  it('starts at 0 and aggregates bytes across files arriving in parallel', () => {
    const p = cfrStart();
    expect(p.snapshot().percent).toBe(0);
    p.received('scrollMap', 1_000_000);
    p.received('subsectionIndex', 500_000);
    const s = p.snapshot();
    expect(s.loadedBytes).toBe(1_500_000);
    expect(s.totalBytes).toBeNull(); // opening chunks not known yet
    expect(s.percent).toBeGreaterThan(0);
    expect(s.stage).toBe('index');
  });

  it('never passes a file\'s size, even if more bytes arrive than expected (compression mismatch)', () => {
    const p = new PreviewProgress();
    p.expectIndex({ manifest: 100, scrollMap: 100, subsectionIndex: 100 }, 0);
    p.received('manifest', 100);
    p.downloaded('manifest');
    p.received('scrollMap', 900); // e.g. decoded bytes counted against a compressed length
    const a = p.snapshot().percent;
    p.received('subsectionIndex', 5000);
    const b = p.snapshot().percent;
    expect(b).toBeGreaterThanOrEqual(a);
    expect(b).toBeLessThanOrEqual(50); // downloads are at most a third of the work
  });

  it('is monotonic through every stage and reaches 100 only when the reader is painted', () => {
    const p = cfrStart();
    const seen: number[] = [];
    p.subscribe(s => seen.push(s.percent));
    const chunk = 64 * 1024;
    for (const [k, size] of [['manifest', CFR.manifest], ['scrollMap', CFR.scrollMap], ['subsectionIndex', CFR.subsectionIndex]] as const) {
      for (let n = 0; n < size; n += chunk) p.received(k, Math.min(chunk, size - n));
      p.downloaded(k);
    }
    p.parsedIndex('manifest'); p.parsedIndex('scrollMap'); p.parsedIndex('subsectionIndex');
    const beforeModel = p.snapshot().percent;
    p.builtModel();
    expect(p.snapshot().percent).toBeGreaterThan(beforeModel);
    p.expectChunks({ 'chunk:c000': CFR.chunks.c000 });
    for (let n = 0; n < CFR.chunks.c000; n += chunk) p.received('chunk:c000', Math.min(chunk, CFR.chunks.c000 - n));
    p.downloaded('chunk:c000');
    p.parsedChunk('chunk:c000');
    const beforePaint = p.snapshot();
    expect(beforePaint.percent).toBeLessThanOrEqual(99);
    expect(beforePaint.totalBytes).toBe(CFR.manifest + CFR.scrollMap + CFR.subsectionIndex + CFR.chunks.c000);
    expect(beforePaint.loadedBytes).toBe(beforePaint.totalBytes);
    p.paintedReader();
    expect(p.snapshot().percent).toBe(100);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(new Set(seen).size).toBeGreaterThan(20);
    expect(seen[seen.length - 1]).toBe(100);
  });

  it('moves through the stages in order', () => {
    const p = cfrStart();
    const stages: string[] = [p.snapshot().stage];
    p.subscribe(s => { if (stages[stages.length - 1] !== s.stage) stages.push(s.stage); });
    p.downloaded('manifest');
    expect(p.snapshot().stage).toBe('outline');
    p.downloaded('scrollMap'); p.downloaded('subsectionIndex');
    expect(p.snapshot().stage).toBe('prepare');
    p.parsedIndex('manifest'); p.parsedIndex('scrollMap'); p.parsedIndex('subsectionIndex');
    p.builtModel();
    expect(p.snapshot().stage).toBe('pages');
    p.expectChunks({ 'chunk:c000': CFR.chunks.c000 });
    p.downloaded('chunk:c000'); p.parsedChunk('chunk:c000');
    p.paintedReader();
    expect(stages).toEqual(['index', 'outline', 'prepare', 'pages', 'ready']);
  });

  it('does not go backward when the opening chunks turn out larger than the reserve', () => {
    const p = cfrStart();
    for (const k of ['manifest', 'scrollMap', 'subsectionIndex']) p.downloaded(k);
    p.parsedIndex('manifest'); p.parsedIndex('scrollMap'); p.parsedIndex('subsectionIndex');
    p.builtModel();
    const before = p.snapshot().percent;
    p.expectChunks({ 'chunk:c000': 900_000, 'chunk:c001': 900_000, 'chunk:c002': 900_000 });
    expect(p.snapshot().percent).toBeGreaterThanOrEqual(before);
  });

  it('handles unknown sizes by counting files, still reaching 100 only at paint', () => {
    const p = new PreviewProgress();
    p.expectIndex({ manifest: null, scrollMap: null, subsectionIndex: null });
    p.received('scrollMap', 12345);
    expect(p.snapshot().totalBytes).toBeNull();
    expect(p.snapshot().loadedBytes).toBe(12345);
    p.downloaded('manifest'); p.downloaded('scrollMap'); p.downloaded('subsectionIndex');
    p.parsedIndex('manifest'); p.parsedIndex('scrollMap'); p.parsedIndex('subsectionIndex');
    p.builtModel();
    p.expectChunks({ 'chunk:c000': null });
    p.received('chunk:c000', 1000);
    p.downloaded('chunk:c000'); p.parsedChunk('chunk:c000');
    const s = p.snapshot();
    expect(s.percent).toBeGreaterThan(50);
    expect(s.percent).toBeLessThanOrEqual(99);
    expect(s.filesDone).toBe(4);
    expect(s.filesTotal).toBe(4);
    p.paintedReader();
    expect(p.snapshot().percent).toBe(100);
  });

  it('stops at the last value and reports the error', () => {
    const p = cfrStart();
    p.received('scrollMap', 2_000_000);
    const before = p.snapshot().percent;
    p.fail('Could not load previews/cfr-title-26/scroll-map.json (503)');
    const s = p.snapshot();
    expect(s.stage).toBe('error');
    expect(s.error).toContain('503');
    expect(s.percent).toBe(before);
    p.received('scrollMap', 500_000);
    expect(p.snapshot().percent).toBe(before);
  });

  it('formats sizes', () => {
    expect(formatBytes(205406)).toBe('205 KB');
    expect(formatBytes(6434562)).toBe('6.4 MB');
  });
});
