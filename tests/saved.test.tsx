// @vitest-environment jsdom
/** Saved uploads and link-loaded files: IndexedDB storage, the Home dropdown, and the Upload list. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeIdb, type FakeIdb } from './fakeIdb';
import { fileKey, listSaved, openSaved, removeSaved, saveDocument, savedLabel, urlKey } from '../src/lib/saved';
import { openDocument } from '../src/lib/documents';
import { parseFile } from '../src/parsers';
import { App } from '../src/App';
import { SettingsPage } from '../src/ui/SettingsPage';
import { savePage } from '../src/lib/place';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let idb: FakeIdb;
beforeEach(() => { idb = installFakeIdb(); localStorage.clear(); sessionStorage.clear(); location.hash = ''; });

const md = (name: string, text = '# Chapter One\n\nHello there.\n\n## Part A\n\nMore text.') => new File([text], name, { type: 'text/markdown' });
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise(r => setTimeout(r, 10)); }); };

let host: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | undefined;
async function mountApp(hash = '#/') {
  location.hash = hash;
  host = document.createElement('div'); document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(App)); });
  await settle();
  return host;
}
async function go(hash: string) {
  await act(async () => { location.hash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); });
  await settle();
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); host = null; root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function uploadFile(h: HTMLElement, file: File) {
  const input = h.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle(20);
}

const dropdown = (h: HTMLElement) => h.querySelector<HTMLSelectElement>('#preview-doc')!;

describe('saved document storage', () => {
  it('stores a parsed document and reopens it with the same content', async () => {
    const src = await parseFile(md('notes.md'));
    const r = await saveDocument(src, { key: 'file:notes.md:1', origin: 'notes.md', fromUrl: false });
    expect(r.ok).toBe(true);
    const list = await listSaved();
    expect(list.map(m => [m.title, m.pageCount])).toEqual([['Chapter One', src.manifest.pageCount]]);
    const back = await openSaved((r as { id: string }).id);
    expect(back.manifest).toEqual(src.manifest);
    expect(back.scrollMap).toEqual(src.scrollMap);
    const chunk = src.manifest.chunks[0].id;
    expect(await back.loadChunk(chunk)).toEqual(await src.loadChunk(chunk));
    const viaReader = await openDocument('saved:' + (r as { id: string }).id);
    expect(viaReader.manifest.title).toBe('Chapter One');
  });

  it('replaces an earlier save with the same key instead of adding a duplicate', async () => {
    const a = await parseFile(md('notes.md'));
    await saveDocument(a, { key: fileKey(md('notes.md')), origin: 'notes.md', fromUrl: false });
    await saveDocument(a, { key: fileKey(md('notes.md')), origin: 'notes.md', fromUrl: false });
    await saveDocument(a, { key: fileKey(new File(['x'], 'notes.md')), origin: 'notes.md', fromUrl: false });
    expect(await listSaved()).toHaveLength(2);
  });

  it('lists newest first and moves a reopened file to the top', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const s = await parseFile(md('a.md'));
      vi.setSystemTime(1000); const a = await saveDocument(s, { key: 'a', origin: 'a', fromUrl: false }) as { id: string };
      vi.setSystemTime(2000); await saveDocument(s, { key: 'b', origin: 'b', fromUrl: false });
      expect((await listSaved()).map(m => m.key)).toEqual(['b', 'a']);
      vi.setSystemTime(3000); await openSaved(a.id);
      await new Promise(r => setTimeout(r, 0));
      expect((await listSaved()).map(m => m.key)).toEqual(['a', 'b']);
    } finally { vi.useRealTimers(); }
  });

  it('formats labels like the built-in previews', () => {
    expect(savedLabel({ title: 'My Document', pageCount: 14 })).toBe('My Document (14 pages)');
    expect(savedLabel({ title: 'One', pageCount: 1 })).toBe('One (1 page)');
    expect(savedLabel({ title: 'Big', pageCount: 4213 })).toBe('Big (4,213 pages)');
    expect(urlKey(' https://x.org/a.md#top ')).toBe('url:https://x.org/a.md');
  });

  it('skips corrupted records and reports missing ones clearly', async () => {
    const s = await parseFile(md('a.md'));
    await saveDocument(s, { key: 'a', origin: 'a', fromUrl: false });
    idb.raw().set('bad', { id: 'bad', title: 5 });
    idb.raw().set('half', { id: 'half', key: 'h', title: 'Half', pageCount: 2, savedAt: 1 });
    expect((await listSaved()).map(m => m.key)).toEqual(['a']);
    await expect(openSaved('half')).rejects.toThrow('no longer on this device');
    await expect(openSaved('nope')).rejects.toThrow('no longer on this device');
  });

  it('fails softly when IndexedDB is missing or blocked', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    const s = await parseFile(md('a.md'));
    expect(await saveDocument(s, { key: 'a', origin: 'a', fromUrl: false })).toEqual({ ok: false, reason: 'unavailable' });
    expect(await listSaved()).toEqual([]);
    Object.defineProperty(globalThis, 'indexedDB', { value: { open() { throw new Error('SecurityError'); } }, configurable: true });
    expect((await saveDocument(s, { key: 'a', origin: 'a', fromUrl: false })).ok).toBe(false);
    expect(await listSaved()).toEqual([]);
  });

  it('reports a full storage as quota', async () => {
    const s = await parseFile(md('a.md'));
    idb.failNext = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    expect(await saveDocument(s, { key: 'a', origin: 'a', fromUrl: false })).toEqual({ ok: false, reason: 'quota' });
  });

  it('removes a saved file', async () => {
    const s = await parseFile(md('a.md'));
    const r = await saveDocument(s, { key: 'a', origin: 'a', fromUrl: false }) as { id: string };
    expect(await removeSaved(r.id)).toBe(true);
    expect(await listSaved()).toEqual([]);
  });
});

describe('Upload page saves files', () => {
  it('saves an uploaded file, lists it under Saved on this device, and opens it by its saved link', async () => {
    const h = await mountApp('#/upload');
    expect(h.querySelector('.saved-list')).toBeNull();
    await uploadFile(h, md('notes.md'));
    expect(h.querySelector('.summary')).not.toBeNull();
    expect(h.querySelector('.save-note')).toBeNull();
    const list = await listSaved();
    expect(list).toHaveLength(1);
    expect(h.querySelector('.saved-list h2')?.textContent).toBe('Saved on this device');
    expect(h.querySelector('.saved-title')?.textContent).toBe(savedLabel(list[0]));
    expect(h.querySelector('.summary a.btn')?.getAttribute('href')).toBe('#/read/' + encodeURIComponent('saved:' + list[0].id));
  });

  it('saves a file loaded from a link, marked as from a link', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('# Linked Doc\n\nWords.', { headers: { 'content-type': 'text/markdown' } })));
    const h = await mountApp('#/upload');
    const input = h.querySelector<HTMLInputElement>('#file-url')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'https://x.org/book.md');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { h.querySelector('form.url-load')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await settle(20);
    const list = await listSaved();
    expect(list.map(m => [m.title, m.key, m.fromUrl])).toEqual([['Linked Doc', 'url:https://x.org/book.md', true]]);
    expect(h.querySelector('.saved-origin')?.textContent).toBe('from a link');
  });

  it('still opens the file and shows a quiet note when saving fails', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    const h = await mountApp('#/upload');
    await uploadFile(h, md('notes.md'));
    expect(h.querySelector('.summary')).not.toBeNull();
    expect(h.querySelector('[role=alert]')).toBeNull();
    expect(h.querySelector('.save-note')?.textContent).toContain('could not be saved on this device');
    expect(h.querySelector('.summary a.btn')?.getAttribute('href')).toBe('#/read/upload');
  });

  it('Remove deletes the file from the Upload list and from the Home dropdown', async () => {
    const h = await mountApp('#/upload');
    await uploadFile(h, md('notes.md'));
    await uploadFile(h, new File(['# Other\n\nText.'], 'other.md'));
    expect(h.querySelectorAll('.saved-list li')).toHaveLength(2);
    for (const b of [...h.querySelectorAll<HTMLButtonElement>('.saved-remove')]) { await act(async () => { b.click(); }); await settle(); }
    expect(h.querySelector('.saved-list')).toBeNull();
    await go('#/');
    expect(dropdown(h).querySelector('optgroup')).toBeNull();
  });
});

describe('Home Document dropdown', () => {
  it('looks as before when nothing is saved', async () => {
    const h = await mountApp('#/');
    const sel = dropdown(h);
    expect(sel.querySelector('optgroup')).toBeNull();
    expect(sel.options[sel.selectedIndex].textContent).toBe('U.S. Code Title 26 (4,213 pages)');
  });

  it('shows Your files first with page counts, keeps the default preview, and Preview opens the saved file', async () => {
    const s = await parseFile(md('notes.md'));
    const r = await saveDocument(s, { key: 'a', origin: 'notes.md', fromUrl: false }) as { id: string };
    const h = await mountApp('#/');
    const sel = dropdown(h);
    const group = sel.querySelector('optgroup')!;
    expect(group.getAttribute('label')).toBe('Your files');
    expect(sel.firstElementChild).toBe(group);
    expect([...group.querySelectorAll('option')].map(o => o.textContent)).toEqual([savedLabel({ title: 'Chapter One', pageCount: s.manifest.pageCount })]);
    expect(sel.options[sel.selectedIndex].textContent).toBe('U.S. Code Title 26 (4,213 pages)');
    await act(async () => {
      sel.value = 'saved:' + r.id;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => { sel.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await settle(20);
    expect(decodeURIComponent(location.hash)).toBe('#/read/saved:' + r.id);
    expect(h.textContent).toContain('Hello there.');
  });

  it('reopens a saved file from its URL after a reload, and Settings goes back to it by title', async () => {
    const s = await parseFile(md('notes.md'));
    const r = await saveDocument(s, { key: 'a', origin: 'notes.md', fromUrl: false }) as { id: string };
    const h = await mountApp('#/read/' + encodeURIComponent('saved:' + r.id));
    expect(h.textContent).toContain('Hello there.');
    savePage('saved:' + r.id, 1);
    const d = document.createElement('div'); d.innerHTML = '';
    const settings = await import('react-dom/server').then(m => m.renderToStaticMarkup(createElement(SettingsPage, { done: '#/read/' + encodeURIComponent('saved:' + r.id) })));
    expect(settings).toContain('#/read/saved');
  });

  it('says so plainly when a saved file was removed', async () => {
    const h = await mountApp('#/read/' + encodeURIComponent('saved:gone'));
    expect(h.querySelector('[role=alert]')?.textContent).toContain('no longer on this device');
  });
});
