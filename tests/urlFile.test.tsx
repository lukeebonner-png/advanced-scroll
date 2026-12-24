// @vitest-environment jsdom
/** Loading a document from a link: validation, format inference, and friendly errors. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkUrl, CORS_ERROR, fileFromUrl, inferFileName, URL_NOTE, UrlError } from '../src/lib/urlFile';
import { getUploaded } from '../src/lib/documents';
import { UploadPage } from '../src/ui/UploadPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const u = (s: string) => new URL(s);
const res = (body: string, init: ResponseInit = {}) => new Response(body, init);

describe('link validation', () => {
  it('accepts http and https links', () => {
    expect(checkUrl('https://example.com/a.txt').href).toBe('https://example.com/a.txt');
    expect(checkUrl('  http://example.com/b.md ').protocol).toBe('http:');
  });
  it('rejects other schemes and nonsense with a friendly message', () => {
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/plain,hi', 'ftp://example.com/a.txt']) {
      expect(() => checkUrl(bad)).toThrow('Only links that start with http:// or https:// can be loaded.');
    }
    expect(() => checkUrl('not a link')).toThrow(UrlError);
    expect(() => checkUrl('   ')).toThrow('Enter a link to a file, starting with https://.');
  });
});

describe('file name and format inference', () => {
  it('uses a supported extension from the URL path, ignoring query strings', () => {
    expect(inferFileName(u('https://x.org/docs/Notes.MD?dl=1'), 'application/octet-stream', null)).toBe('Notes.MD');
    expect(inferFileName(u('https://x.org/a%20b.pdf'), null, null)).toBe('a b.pdf');
  });
  it('prefers a supported Content-Disposition file name', () => {
    expect(inferFileName(u('https://x.org/download?id=7'), null, 'attachment; filename="Book.epub"')).toBe('Book.epub');
    expect(inferFileName(u('https://x.org/download'), null, "attachment; filename*=UTF-8''R%C3%A9sum%C3%A9.docx")).toBe('Résumé.docx');
  });
  it('falls back to the Content-Type when the link has no supported extension', () => {
    const cases: [string, string][] = [
      ['text/plain; charset=utf-8', 'txt'], ['application/pdf', 'pdf'], ['text/markdown', 'md'],
      ['application/epub+zip', 'epub'], ['text/html; charset=UTF-8', 'html'], ['application/xhtml+xml', 'html'],
      ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'], ['application/json', 'json'],
    ];
    for (const [type, ext] of cases) expect(inferFileName(u('https://x.org/article'), type, null), type).toBe(`article.${ext}`);
    expect(inferFileName(u('https://x.org/'), 'text/html', null)).toBe('document.html');
    expect(inferFileName(u('https://x.org/page.php'), 'text/html', null)).toBe('page.html');
  });
  it('says clearly when the kind of file cannot be told, and passes unknown extensions to the parser', () => {
    expect(() => inferFileName(u('https://x.org/'), 'application/octet-stream', null)).toThrow(/Couldn’t tell what kind of file/);
    expect(inferFileName(u('https://x.org/old.doc'), 'application/msword', null)).toBe('old.doc');
  });
});

describe('fetching a link', () => {
  it('returns a File named for its format', async () => {
    const fetcher = vi.fn(async () => res('# Title\n\nBody', { headers: { 'content-type': 'text/markdown' } }));
    const file = await fileFromUrl('https://x.org/readme', fetcher as never);
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe('readme.md');
    expect(await file.text()).toBe('# Title\n\nBody');
    expect(fetcher).toHaveBeenCalledWith('https://x.org/readme', expect.objectContaining({ credentials: 'omit' }));
  });
  it('does not fetch a rejected scheme', async () => {
    const fetcher = vi.fn();
    await expect(fileFromUrl('javascript:alert(1)', fetcher as never)).rejects.toThrow('Only links');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('reports HTTP errors with the status', async () => {
    for (const status of [404, 403, 500]) {
      const fetcher = vi.fn(async () => res('nope', { status }));
      await expect(fileFromUrl('https://x.org/a.txt', fetcher as never)).rejects.toThrow(`That link answered with an error (${status}`);
    }
  });
  it('explains a CORS or network failure in plain words', async () => {
    const fetcher = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(fileFromUrl('https://x.org/a.txt', fetcher as never)).rejects.toThrow(CORS_ERROR);
    expect(CORS_ERROR).toContain('no server');
    expect(CORS_ERROR).toContain('save the file and upload it instead');
  });
});

describe('Upload page link field', () => {
  let host: HTMLDivElement | null = null;
  afterEach(() => { host?.remove(); host = null; vi.unstubAllGlobals(); });
  const mount = async () => {
    host = document.createElement('div'); document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(UploadPage)); });
    return host;
  };
  const load = async (h: HTMLElement, value: string) => {
    const input = h.querySelector<HTMLInputElement>('#file-url')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { h.querySelector('form.url-load')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    for (let i = 0; i < 20; i++) await act(async () => { await new Promise(r => setTimeout(r, 10)); });
  };

  it('shows the field, Load button and the no-server note under the drop area', async () => {
    const h = await mount();
    expect(h.querySelector('h1')?.textContent).toBe('Read your own file');
    const drop = h.querySelector('.drop')!, form = h.querySelector('form.url-load')!;
    expect(drop.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.querySelector('label')?.textContent).toBe('Or load from a link');
    expect(form.querySelector('button')?.textContent).toBe('Load');
    expect(form.querySelector('.url-note')?.textContent).toBe(URL_NOTE + ' Learn more');
    const more = form.querySelector('.url-note a')!;
    expect(more.textContent).toBe('Learn more');
    expect(more.getAttribute('href')).toBe('#/url-limits');
  });

  it('loads a linked Markdown file through the same parser as an upload', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res('# Chapter One\n\nHello there.\n\n## Part A\n\nMore text.', { headers: { 'content-type': 'text/markdown' } })));
    const h = await mount();
    await load(h, 'https://x.org/book');
    expect(h.querySelector('[role=alert]')).toBeNull();
    const summary = h.querySelector('.summary');
    expect(summary?.textContent).toContain('Open in reader');
    expect(getUploaded()?.manifest.title).toBe('Chapter One');
    expect(getUploaded()?.scrollMap.some(s => s.heading === 'Chapter One')).toBe(true);
  });

  it('reads linked HTML through the safe text parser', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res('<html><head><title>x</title></head><body><h1>Linked Page</h1><p>Words.</p><script>window.__pwned = 1</script></body></html>', { headers: { 'content-type': 'text/html' } })));
    const h = await mount();
    await load(h, 'https://x.org/page');
    expect(getUploaded()?.scrollMap.some(s => s.heading === 'Linked Page')).toBe(true);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    expect(h.querySelector('script')).toBeNull();
  });

  it('shows the friendly CORS message and the scheme message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const h = await mount();
    await load(h, 'https://blocked.example/a.txt');
    const alert = h.querySelector('[role=alert]')!;
    expect(alert.textContent).toBe(CORS_ERROR + ' Learn more');
    expect(alert.querySelector('a')?.getAttribute('href')).toBe('#/url-limits');
    await load(h, 'file:///tmp/a.txt');
    expect(h.querySelector('[role=alert]')?.textContent).toBe('Only links that start with http:// or https:// can be loaded.');
    expect(h.querySelector('[role=alert] a')).toBeNull();
  });
});

describe('the link limits page', () => {
  let host: HTMLDivElement | null = null;
  afterEach(() => { host?.remove(); host = null; location.hash = ''; });
  it('opens at #/url-limits, leads with the upside of document links, and goes back Home', async () => {
    const { App } = await import('../src/App');
    location.hash = '#/url-limits';
    host = document.createElement('div'); document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(App)); });
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await act(async () => { await new Promise(r => setTimeout(r, 10)); });
    expect(host.querySelector('h1')?.textContent).toBe('Loading from a link');
    const heads = [...host.querySelectorAll('.url-limits section h2')].map(h => h.textContent);
    expect(heads).toEqual([
      'Opening documents straight from a link',
      'Why some links won’t load, and how common blocking is',
      'Web page links open one page, not the live site',
      'If a link is blocked',
      'Link rules and supported formats',
    ]);
    expect(host.querySelector('.url-limits a[href="#/upload"]')).not.toBeNull();
    expect(host.textContent).toContain('fuzz-box');
    const back = host.querySelector<HTMLAnchorElement>('.appbar a.app-back')!;
    expect(back.getAttribute('href')).toBe('#/');
    expect(back.textContent).toContain('Home');
    expect(host.querySelector('footer')).toBeNull();
    await act(async () => { back.click(); });
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await act(async () => { await new Promise(r => setTimeout(r, 10)); });
    expect(location.hash === '' || location.hash === '#/').toBe(true);
    expect(host.querySelector('main.landing')).not.toBeNull();
  });
});
