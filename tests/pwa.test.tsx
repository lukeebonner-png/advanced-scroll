// @vitest-environment jsdom
/** Installing as an app: the manifest, the Home button, and the install directions page. */
import { readFileSync, existsSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { detectPlatform } from '../src/lib/install';
import { InstallPage, orderGuides } from '../src/ui/InstallPage';
import { Landing } from '../src/ui/Landing';
import { SettingsPage } from '../src/ui/SettingsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const html = (el: React.ReactElement) => { const d = document.createElement('div'); d.innerHTML = renderToStaticMarkup(el); return d; };

describe('the web app manifest', () => {
  const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  it('names Advanced Scroll, uses Scroll as the home screen label, and opens standalone from the app folder', () => {
    expect(m.name).toBe('Advanced Scroll');
    expect(m.short_name).toBe('Scroll');
    expect(m.description).toBe('Variable-speed scroll bar and magnifying fuzz box for very long documents.');
    expect([m.start_url, m.scope, m.display]).toEqual(['./', './', 'standalone']);
    expect([m.background_color, m.theme_color]).toEqual(['#fbf9f4', '#fbf9f4']);
  });
  it('lists 192, 512 and maskable 512 icons that exist', () => {
    expect(m.icons.map((i: { sizes: string; purpose: string }) => [i.sizes, i.purpose])).toEqual([['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]);
    for (const i of m.icons) expect(existsSync('public/' + i.src)).toBe(true);
    expect(existsSync('public/icons/apple-touch-icon.png')).toBe(true);
  });
  it('is linked from index.html, with a slate-blue favicon', () => {
    const index = readFileSync('index.html', 'utf8');
    expect(index).toContain('<link rel="manifest" href="./manifest.webmanifest" />');
    expect(index).toContain('rel="apple-touch-icon"');
    expect(index).toContain('apple-mobile-web-app-capable');
    expect(index).toContain('<meta name="apple-mobile-web-app-title" content="Scroll" />');
    expect(index).toContain('%231f5f8b');
    expect(index).not.toContain('%238a1c2c');
  });
  it('the service worker never precaches the preview documents', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    const shell = sw.match(/const SHELL = \[([^\]]*)\]/)![1];
    expect(shell).not.toContain('previews');
    expect(sw).toContain("previews/");
  });
});

describe('detecting the device', () => {
  it('tells iPhone, iPad, Android Chrome, other Android browsers and computers apart', () => {
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', 5)).toBe('ios');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', 5)).toBe('ios');
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36', 5)).toBe('android-chrome');
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36', 5)).toBe('android-other');
    expect(detectPlatform('Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0', 5)).toBe('android-other');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0 Safari/537.36', 0)).toBe('desktop');
  });
  it('treats DuckDuckGo on Android as another Android browser, not Chrome', () => {
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36 DuckDuckGo/5', 5)).toBe('android-other');
  });
  it('puts the detected device first and keeps all four', () => {
    for (const p of ['ios', 'android-chrome', 'android-other', 'desktop'] as const) {
      const ids = orderGuides(p).map(g => g.id);
      expect(ids[0]).toBe(p);
      expect([...ids].sort()).toEqual(['android-chrome', 'android-other', 'desktop', 'ios']);
    }
  });
});

describe('the Install app page', () => {
  const page = html(createElement(InstallPage));
  it('has < Home on the left, nothing on the right, and no buttons in the body', () => {
    const back = page.querySelector('.appbar a.app-back')!;
    expect(back.getAttribute('href')).toBe('#/');
    expect(back.textContent).toBe('Home');
    expect(page.querySelectorAll('.appbar a, .appbar button')).toHaveLength(1);
    expect(page.textContent).not.toContain('Done');
    expect(page.querySelector('main a, main button')).toBeNull();
  });
  it('explains installing and gives directions for each device, spelling out pages', () => {
    expect(page.textContent).toContain('opens full screen without the browser’s bars');
    expect(page.textContent).toContain('stay in your browser on this device');
    const titles = [...page.querySelectorAll('.install-guide summary span:first-child')].map(s => s.textContent);
    expect(titles).toHaveLength(4);
    expect(page.querySelectorAll('.install-tag')).toHaveLength(1);
    expect(page.querySelector('.install-guide')!.hasAttribute('open')).toBe(true);
    for (const t of [
      'Add to Home Screen', 'Install app', 'Samsung Internet', 'Firefox', 'Add to Dock',
      'iOS 26', '•••', 'iOS 27', 'three lines on the left side of the address bar', 'iOS 18 or earlier', 'View More', 'Edit Actions', 'Open as Web App', 'labelled Scroll',
      'Install and create shortcut', 'Add to Home screen', 'Create shortcut', 'is gray', 'Settings',
      'right end of the bottom toolbar', 'Add page to', 'Add automatically',
      'Cast, save, and share', 'Install page as app…', 'More tools', 'Install this site as an app', 'macOS 14 or later',
    ]) expect(page.textContent).toContain(t);
    expect(page.textContent).not.toContain('Install Advanced Scroll');
    expect(page.textContent).not.toContain('≡');
    expect(page.textContent).not.toMatch(/\bpp\b/);
  });
  it('pairs the steps with labelled pictures, each with a ring around what to tap, and no links or buttons', () => {
    const pics = [...page.querySelectorAll('.install-pic svg')];
    expect(pics.length).toBeGreaterThanOrEqual(20);
    for (const svg of pics) {
      expect(svg.getAttribute('role')).toBe('img');
      expect((svg.getAttribute('aria-label') || '').length).toBeGreaterThan(10);
      expect(svg.querySelector('.iv-ring')).not.toBeNull();
    }
    for (const li of page.querySelectorAll('.install-steps > li')) expect(li.querySelector('.install-step-body')).not.toBeNull();
    expect(page.querySelector('main a, main button')).toBeNull();
    expect(page.querySelectorAll('.install-guide .install-steps')).toHaveLength(4);
  });
  it('the service worker cache is advanced-scroll-v20', () => {
    expect(readFileSync('public/sw.js', 'utf8')).toContain("const VERSION = 'v20';");
  });
});

describe('the Home screen Install app button', () => {
  it('sits with Import your own file and Settings', () => {
    const links = [...html(createElement(Landing)).querySelectorAll('.actions a')].map(a => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([['Import your file', '#/upload'], ['Settings', '#/settings'], ['Install', '#/install']]);
  });
  it('is hidden when already running installed', async () => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const el = document.body.appendChild(document.createElement('div'));
    let root: ReturnType<typeof createRoot> | undefined;
    try {
      await act(async () => { root = createRoot(el); root.render(createElement(Landing)); });
      expect([...el.querySelectorAll('.actions a')].map(a => a.textContent)).toEqual(['Import your file', 'Settings']);
    } finally {
      act(() => root?.unmount()); el.remove();
      Object.defineProperty(navigator, 'standalone', { value: undefined, configurable: true });
    }
  });
  it('shows when running in a browser tab', async () => {
    const el = document.body.appendChild(document.createElement('div'));
    let root: ReturnType<typeof createRoot> | undefined;
    await act(async () => { root = createRoot(el); root.render(createElement(Landing)); });
    expect([...el.querySelectorAll('.actions a')].map(a => a.textContent)).toEqual(['Import your file', 'Settings', 'Install']);
    act(() => root?.unmount()); el.remove();
  });
});

describe('the #/install route', () => {
  let root: ReturnType<typeof createRoot> | undefined;
  afterEach(() => { act(() => root?.unmount()); location.hash = ''; });
  it('opens the install page from Home and returns Home', async () => {
    const el = document.body.appendChild(document.createElement('div'));
    window.scrollTo = () => {};
    await act(async () => { root = createRoot(el); root.render(createElement(App)); });
    await act(async () => { location.hash = '#/install'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(el.querySelector('.install')).not.toBeNull();
    expect(el.querySelector('.landing')).toBeNull();
    await act(async () => { location.hash = '#/'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(el.querySelector('.landing')).not.toBeNull();
  });
});

describe('the permanent Settings Install button', () => {
  it('links to #/install in a browser tab with no install prompt', () => {
    const page = html(createElement(SettingsPage, { done: '#/' }));
    const link = page.querySelector('section[aria-labelledby="set-app"] a');
    expect(link?.textContent).toBe('Install');
    expect(link?.getAttribute('href')).toBe('#/install');
  });
  it('stays visible when running standalone or after appinstalled fires', async () => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    const el = document.body.appendChild(document.createElement('div'));
    let root: ReturnType<typeof createRoot> | undefined;
    try {
      await act(async () => { root = createRoot(el); root.render(createElement(SettingsPage, { done: '#/' })); });
      await act(async () => { window.dispatchEvent(new Event('appinstalled')); });
      const link = el.querySelector('section[aria-labelledby="set-app"] a');
      expect(link?.textContent).toBe('Install');
      expect(link?.getAttribute('href')).toBe('#/install');
    } finally {
      act(() => root?.unmount()); el.remove();
      Object.defineProperty(navigator, 'standalone', { value: undefined, configurable: true });
    }
  });
});
