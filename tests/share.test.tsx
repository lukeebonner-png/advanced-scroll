// @vitest-environment jsdom
/** The Home screen Share button, ported from Common Prayer's live Home screen. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { Landing } from '../src/ui/Landing';
import { ShareButton, homeShareUrl, shareOrCopy } from '../src/ui/ShareButton';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const html = (el: React.ReactElement) => { const d = document.createElement('div'); d.innerHTML = renderToStaticMarkup(el); return d; };

function setNav(share?: unknown, canShare?: unknown) {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true });
}
function setClipboard(writeText?: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value: writeText ? { writeText } : undefined, configurable: true });
}

async function mount(el: React.ReactElement) {
  const host = document.body.appendChild(document.createElement('div'));
  let root: ReturnType<typeof createRoot> | undefined;
  await act(async () => { root = createRoot(host); root.render(el); });
  return { host, unmount: async () => { await act(async () => root?.unmount()); host.remove(); } };
}

afterEach(() => { vi.useRealTimers(); setNav(undefined, undefined); setClipboard(undefined); location.hash = ''; });

describe('Share button on the Home screen', () => {
  it('is an outlined pill with the Lucide share-2 icon and the label Share, centered right above the MIT License line', () => {
    const page = html(createElement(Landing));
    const share = page.querySelector('.share-foot')!;
    expect(share).not.toBeNull();
    const btn = share.querySelector('button.share-btn.pill-outline')!;
    expect(btn.textContent).toBe('Share');
    expect(btn.getAttribute('aria-label')).toBe('Share');
    expect(btn.querySelectorAll('svg circle')).toHaveLength(3);
    expect(btn.querySelectorAll('svg line')).toHaveLength(2);
    expect(share.querySelector('.share-copied')?.getAttribute('aria-live')).toBe('polite');
    expect(share.nextElementSibling?.classList.contains('license-line')).toBe(true);
    expect(share.nextElementSibling?.textContent).toBe('MIT License · Copyright © 2026 Luke Bonner');
    expect(page.querySelector('main.landing')!.lastElementChild).toBe(share.nextElementSibling);
    // no Settings gear, preview icon or prayer-access dropdown
    expect(share.querySelectorAll('button')).toHaveLength(1);
    expect(share.querySelector('select')).toBeNull();
    const src = readFileSync('src/ui/ShareButton.tsx', 'utf8');
    expect(src).toContain('Lucide “share-2”, ISC License');
    expect(src).not.toContain('Tabler');
  });

  it('pairs the GitHub icon link on the right of Share, centered together right above the MIT License line', () => {
    const page = html(createElement(Landing));
    const foot = page.querySelector('.share-foot')!;
    expect(foot.getAttribute('aria-label')).toBe('Share and GitHub');
    const row = foot.querySelector('.share-row')!;
    const items = [...row.children];
    expect(items).toHaveLength(2);
    expect([items[0].tagName, items[0].textContent]).toEqual(['BUTTON', 'Share']);
    const gh = items[1] as HTMLAnchorElement;
    expect(gh.tagName).toBe('A');
    expect(gh.classList.contains('github-link')).toBe(true);
    expect(gh.classList.contains('pill-outline')).toBe(true);
    expect(gh.getAttribute('href')).toBe('https://github.com/lukeebonner-png/advanced-scroll');
    expect(gh.getAttribute('target')).toBe('_blank');
    expect(gh.getAttribute('rel')).toBe('noopener noreferrer');
    expect(gh.getAttribute('aria-label')).toBe('GitHub');
    expect(gh.getAttribute('title')).toBe('GitHub');
    expect(gh.textContent).toBe('GitHub');
    expect(gh.querySelector('span')?.textContent).toBe('GitHub');
    expect(gh.querySelector('svg path')).not.toBeNull();
    expect(foot.nextElementSibling?.classList.contains('license-line')).toBe(true);
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.share-row \{[^}]*justify-content: center; gap: 8px;/);
    expect(css).not.toMatch(/margin-top: auto/);
    expect(css).not.toMatch(/github-link[^}]*width: 48px/);
  });

  it('is styled like Common Prayer: 48px outlined pill, ink-2, app color on hover/focus', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.share-btn \{[^}]*min-height: 48px;[^}]*color: var\(--ink-2\)[^}]*border-radius: 999px/);
    expect(css).toMatch(/\.share-btn\.pill-outline \{ border: 1px solid var\(--rule\)/);
    expect(css).toMatch(/\.share-btn\.pill-outline:hover, \.share-btn\.pill-outline:focus-visible \{ border-color: var\(--app\); \}/);
    expect(css).toMatch(/\.share-copied \{[^}]*opacity: 0; transition: opacity \.2s ease;/);
  });

  it('does not appear on Settings, Install, Upload, License or the reader', async () => {
    for (const h of ['#/settings', '#/install', '#/upload', '#/license']) {
      location.hash = h;
      const m = await mount(createElement(App));
      expect(m.host.querySelector('.share-btn, .github-link'), h).toBeNull();
      await m.unmount();
    }
    for (const f of ['SettingsPage', 'InstallPage', 'UploadPage', 'LicensePage', 'ReaderPage', 'Reader', 'DocumentReader', 'TopBar']) {
      expect(readFileSync(`src/ui/${f}.tsx`, 'utf8'), f).not.toContain('ShareButton');
    }
  });

  it('shares the clean Home address', () => {
    expect(homeShareUrl({ origin: 'https://advanced-scroll.pages.dev', pathname: '/', search: '' })).toBe('https://advanced-scroll.pages.dev/');
  });

  it('opens the system share sheet with the title and link when the browser has one', async () => {
    const share = vi.fn(async () => {});
    const write = vi.fn(async () => {});
    setNav(share); setClipboard(write);
    const m = await mount(createElement(ShareButton));
    await act(async () => { (m.host.querySelector('.share-btn') as HTMLButtonElement).click(); });
    expect(share).toHaveBeenCalledWith({ title: 'Advanced Scroll', url: window.location.origin + window.location.pathname });
    expect(write).not.toHaveBeenCalled();
    expect(m.host.querySelector('.share-copied')?.textContent).toBe('');
    await m.unmount();
  });

  it('copies nothing and says nothing when the share sheet is closed', async () => {
    const share = vi.fn(async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); });
    const write = vi.fn(async () => {});
    setNav(share); setClipboard(write);
    const m = await mount(createElement(ShareButton));
    await act(async () => { (m.host.querySelector('.share-btn') as HTMLButtonElement).click(); });
    expect(write).not.toHaveBeenCalled();
    expect(m.host.querySelector('.share-copied')?.textContent).toBe('');
    await m.unmount();
  });

  it('copies the link and announces "Link copied" for 1800 ms when there is no share sheet', async () => {
    vi.useFakeTimers();
    const write = vi.fn(async () => {});
    setNav(undefined); setClipboard(write);
    const m = await mount(createElement(ShareButton));
    await act(async () => { (m.host.querySelector('.share-btn') as HTMLButtonElement).click(); });
    expect(write).toHaveBeenCalledWith(window.location.origin + window.location.pathname + window.location.search);
    const note = m.host.querySelector('.share-copied')!;
    expect(note.textContent).toBe('Link copied');
    expect(note.classList.contains('on')).toBe(true);
    await act(async () => { vi.advanceTimersByTime(1700); });
    expect(note.textContent).toBe('Link copied');
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(note.textContent).toBe('');
    expect(note.classList.contains('on')).toBe(false);
    await m.unmount();
  });

  it('falls back to copying when the share sheet fails for a reason other than closing', async () => {
    const copy = vi.fn(async () => true);
    const nav = { share: async () => { throw Object.assign(new Error('busy'), { name: 'NotAllowedError' }); } };
    expect(await shareOrCopy({ title: 'Advanced Scroll', url: 'u' }, nav as never, copy)).toBe('copied');
    expect(copy).toHaveBeenCalledWith('u');
    const no = { share: async () => {}, canShare: () => false };
    expect(await shareOrCopy({ title: 'Advanced Scroll', url: 'u'  } as never, no as never, async () => false)).toBe('failed');
    expect(await shareOrCopy({ title: 'Advanced Scroll', url: 'u' }, { share: async () => { throw { name: 'AbortError' }; } } as never, copy)).toBe('cancelled');
  });
});

describe('Home screen third feature block', () => {
  it('reads the heading and sentences Luke settled on, with no link in the text', () => {
    const trio = html(createElement(Landing)).querySelectorAll('.trio > div');
    const third = trio[trio.length - 1];
    expect(third.querySelector('h2')?.textContent).toBe('No models, no server, open source');
    const ps = third.querySelectorAll('p');
    expect(ps).toHaveLength(2);
    expect(ps[0].textContent).toBe('Indexes come from the document’s own structure by fixed rules. Your files never leave your browser. No AI is used. Code available on GitHub for easy integration into your own projects.');
    expect(ps[1].textContent).toBe('Uploading your file accepts PDF, EPUB, DOCX, TXT, MD, HTML, JSON, and website URL (limits apply).');
    expect(ps[0].querySelector('a')).toBeNull();
    expect(ps[1].querySelector('a')?.textContent).toBe('(limits apply)');
    expect(readFileSync('src/styles.css', 'utf8')).toMatch(/\.trio p \+ p \{ margin-top: calc\(3px \+ 0\.71em\); \}/);
    const links = third.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('#/url-limits');
    expect(links[0].textContent).toBe('(limits apply)');
    expect(links[0].className).toBe('inline-link');
  });
});

describe('simplified Home screen', () => {
  it('has the new subtitle and only the centered open-source info block', () => {
    const page = html(createElement(Landing));
    expect(page.querySelector('.lede')?.textContent).toBe('Scroll large files in one stroke, or walk them heading by heading.');
    const blocks = page.querySelectorAll('.trio > div');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].querySelector('h2')?.textContent).toBe('No models, no server, open source');
    expect(page.textContent).not.toContain('fuzz box');
    expect([...blocks[0].querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['#/url-limits']);
  });
});
