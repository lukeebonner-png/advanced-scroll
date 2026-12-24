// @vitest-environment jsdom
/** Settings, the preview chooser and what Preview opens. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { DEFAULT_PREVIEW, previewLabel, setUploaded } from '../src/lib/documents';
import { savePage, savedPage } from '../src/lib/place';
import { TopBar } from '../src/ui/TopBar';
import { DEFAULTS, FADE_MAX, FADE_MIN, readSettings, secondsLabel, TEXT_PX } from '../src/lib/settings';
import { Landing } from '../src/ui/Landing';
import { SettingsPage } from '../src/ui/SettingsPage';
import { readFileSync } from 'node:fs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const html = (el: React.ReactElement) => { const d = document.createElement('div'); d.innerHTML = renderToStaticMarkup(el); return d; };

describe('settings defaults', () => {
  it('matches the device for text and appearance, and fades after 2 seconds', () => {
    expect(DEFAULTS).toEqual({ magnifier: true, scrollbar: true, fastAutoShow: true, sensitivity: 3, textSize: 'device', appearance: 'device', fadeSec: 2, retainOriginalFont: true, matchUiToDocFont: false });
    expect(TEXT_PX).toEqual([17, 19, 25, 33, 40]);
  });
  it('takes a fade of 1 to 8 whole seconds only', () => {
    expect([FADE_MIN, FADE_MAX]).toEqual([1, 8]);
    for (const n of [1, 8]) expect(readSettings(JSON.stringify({ fadeSec: n })).fadeSec).toBe(n);
    for (const n of [0, 9, 2.5]) expect(readSettings(JSON.stringify({ fadeSec: n })).fadeSec).toBe(2);
    expect([secondsLabel(1), secondsLabel(2)]).toEqual(['1 second', '2 seconds']);
  });
});

describe('the Settings page', () => {
  const page = html(createElement(SettingsPage, { done: '#/' }));
  it('says Appearance and Match device, with the hint', () => {
    expect(page.textContent).toContain('Appearance');
    expect(page.textContent).not.toMatch(/\bTheme\b|\bSystem\b/);
    expect(page.textContent).toContain('Match device follows the light or dark setting on your phone or computer. Choosing Light or Dark keeps it that way on this device only.');
    expect(page.textContent).toContain('Saved on this device.');
    expect([...page.querySelectorAll('input[name=appearance]')].map(i => i.parentElement!.textContent)).toEqual(['Match device', 'Light', 'Dark']);
    expect(page.querySelector('input[name=text][value=device]')!.hasAttribute('checked')).toBe(true);
    expect([...page.querySelectorAll('.set-text-steps label')].map(l => l.textContent)).toEqual(['1', '2', '3', '4', '5']);
  });
  it('has a 1–8 second slider and no dropdown', () => {
    const r = [...page.querySelectorAll('input[type=range]')].find(i => i.closest('.set-field')!.querySelector('.set-label')!.textContent === 'Magnifier fade')!;
    expect([r.getAttribute('min'), r.getAttribute('max'), r.getAttribute('step')]).toEqual(['1', '8', '1']);
    expect(page.querySelector('select')).toBeNull();
  });
  it('groups the controls under Display, Scrolling and App, one level deep', () => {
    expect([...page.querySelectorAll('.settings h2')].map(h => h.textContent)).toEqual(['Display', 'Scrolling', 'App']);
    const groups = [...page.querySelectorAll('.settings section.set-group')];
    expect(groups.map(g => g.getAttribute('aria-labelledby'))).toEqual(['set-display', 'set-scrolling', 'set-app']);
    for (const g of groups) expect(g.querySelector('section, h3, h4')).toBeNull();
    const names = (g: Element) => [...g.querySelectorAll('.set-label')].map(l => l.textContent);
    expect(names(groups[0])).toEqual(['Text size', 'Appearance', 'Retain original document font', 'Match UI to document font']);
    expect(names(groups[1])).toEqual(['Magnifying fuzz box', 'Scroll bar fuzz box', 'Auto-show on fast scroll', 'Fast-scroll sensitivity', 'Magnifier fade']);
    expect(groups[2].querySelector('a.btn')!.getAttribute('href')).toBe('#/install');
  });
  it('keeps every control, its per-setting reset, and the radiogroup, switch and slider roles', () => {
    expect(page.querySelectorAll('[role=radiogroup]')).toHaveLength(2);
    expect([...page.querySelectorAll('input[role=switch]')].map(i => i.getAttribute('aria-label')))
      .toEqual(['Retain original document font', 'Match UI to document font', 'Magnifying fuzz box', 'Scroll bar fuzz box', 'Auto-show on fast scroll']);
    expect(page.querySelectorAll('input[type=range]')).toHaveLength(2);
    const resets = [...page.querySelectorAll('button.set-reset')].map(b => b.getAttribute('aria-label'));
    expect(resets).toEqual(['Text size', 'Appearance', 'Retain original document font', 'Match UI to document font',
      'Magnifying fuzz box', 'Scroll bar fuzz box', 'Auto-show on fast scroll', 'Fast-scroll sensitivity', 'Magnifier fade']
      .map(n => 'Reset ' + n + ' to default'));
    expect(page.querySelector('section[aria-labelledby="set-app"] a')!.textContent).toBe('Install');
    expect(page.querySelector('.set-end button')!.textContent).toBe('Reset all to defaults');
  });
  it('has only the permanent Install link in the body, and Reset all to defaults at the end', () => {
    expect(page.querySelector('nav')).toBeNull();
    expect(page.querySelector('.set-nav')).toBeNull();
    expect([...page.querySelectorAll('.settings a')].map(a => [a.textContent, a.getAttribute('href')])).toEqual([['Install', '#/install']]);
    expect(page.textContent).not.toContain('Back to reading');
    expect(page.textContent).not.toContain('Done');
    expect(page.querySelector('.set-end button')!.textContent).toBe('Reset all to defaults');
  });
});

describe('the Settings top bar names where the back chevron goes', () => {
  afterEach(() => { sessionStorage.clear(); setUploaded(null as never); });
  const back = (page: HTMLElement) => page.querySelector('.appbar .app-back')!;
  const right = (page: HTMLElement) => [...page.querySelectorAll('.appbar-in > :not(.app-back)')];

  it('opened from Home: < Home on the left, nothing on the right, no body buttons', () => {
    const page = html(createElement(SettingsPage, { done: '#/' }));
    expect(back(page).textContent).toBe('Home');
    expect(back(page).getAttribute('href')).toBe('#/');
    expect(back(page).getAttribute('aria-label')).toBe('Back to Home');
    expect(right(page)).toHaveLength(0);
    expect(page.querySelector('.set-done, .set-home')).toBeNull();
    expect(page.querySelector('nav')).toBeNull();
    expect(page.querySelector('.settings h1')!.textContent).toBe('Settings');
  });

  it('opened from a preview: < {title} (page N), with Home on the right and no body buttons', () => {
    sessionStorage.setItem('advanced-scroll:place:usc-title-26', '3292');
    const page = html(createElement(SettingsPage, { done: '#/read/usc-title-26' }));
    expect(back(page).querySelector('.grow')!.textContent).toBe('U.S. Code Title 26');
    expect(back(page).querySelector('.app-back-page')!.textContent).toBe('(page 3,292)');
    expect(back(page).textContent).toBe('U.S. Code Title 26 (page 3,292)');
    expect(back(page).getAttribute('href')).toBe('#/read/usc-title-26');
    expect(back(page).getAttribute('aria-label')).toBe('Back to U.S. Code Title 26 (page 3,292)');
    const r = right(page);
    expect(r.map(e => [e.textContent, e.getAttribute('href')])).toEqual([['Home', '#/']]);
    expect(r[0].classList.contains('set-home')).toBe(true);
    expect(page.querySelector('.set-done')).toBeNull();
    expect(page.textContent).not.toContain('Done');
    expect(page.querySelector('nav')).toBeNull();
    expect(page.textContent).not.toContain('Back to reading');
  });

  it('opened from a preview not yet read past page 1: (page 1)', () => {
    const page = html(createElement(SettingsPage, { done: '#/read/kjv' }));
    expect(back(page).querySelector('.grow')!.textContent).toBe('King James Bible');
    expect(back(page).querySelector('.app-back-page')!.textContent).toBe('(page 1)');
  });

  it('opened from an imported file: its own title and the page it was left on', () => {
    setUploaded({ manifest: { title: 'My Long Uploaded Notes' } } as never);
    savePage('upload', 12);
    const page = html(createElement(SettingsPage, { done: '#/read/upload' }));
    expect(back(page).querySelector('.grow')!.textContent).toBe('My Long Uploaded Notes');
    expect(back(page).querySelector('.app-back-page')!.textContent).toBe('(page 12)');
    expect(back(page).getAttribute('href')).toBe('#/read/upload');
    expect(back(page).getAttribute('aria-label')).toBe('Back to My Long Uploaded Notes (page 12)');
    expect(right(page).map(e => [e.textContent, e.getAttribute('href')])).toEqual([['Home', '#/']]);
    expect(page.querySelector('nav')).toBeNull();
    // Choosing a new file starts it again at page 1.
    setUploaded({ manifest: { title: 'Another File' } } as never);
    expect(savedPage('upload')).toBe(1);
  });

  it('the other top bars keep their plain Back label', () => {
    const page = html(createElement(TopBar, { title: 'Your own file', back: '#/' }));
    expect(back(page).getAttribute('aria-label')).toBe('Back');
    expect(back(page).querySelector('.app-back-page')).toBeNull();
  });
});

describe('the preview chooser', () => {
  const page = html(createElement(Landing));
  it('is one dropdown, shortest first, and one Preview button', () => {
    expect([...page.querySelectorAll('option')].map(o => o.textContent)).toEqual([
      'Federalist Papers (550 pages)', 'Moby-Dick (608 pages)', 'American Standard Version (1,436 pages)', 'King James Bible (1,704 pages)', 'Title 26, Subtitle A (2,540 pages)', 'U.S. Code Title 26 (4,213 pages)', 'Title 26 CFR (18,280 pages)',
    ]);
    expect(page.querySelectorAll('select')).toHaveLength(1);
    expect([...page.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Preview', 'Share']);
    expect(page.querySelector('[role=tab]')).toBeNull();
    expect(DEFAULT_PREVIEW).toBe('usc-title-26');
    const sel = page.querySelector('select')!;
    expect(sel.options[sel.selectedIndex].value).toBe('usc-title-26');
    expect(sel.options[sel.selectedIndex].textContent).toBe('U.S. Code Title 26 (4,213 pages)');
    expect(sel.options[0].value).toBe('federalist');
  });
  it('counts pages in words, singular for one', () => {
    expect(previewLabel({ short: 'One', pages: 1 })).toBe('One (1 page)');
    expect(previewLabel({ short: 'Two', pages: 2 })).toBe('Two (2 pages)');
  });
});

describe('Preview opens the full-screen reader', () => {
  let root: ReturnType<typeof createRoot> | undefined;
  afterEach(() => { act(() => root?.unmount()); location.hash = ''; });
  it('leaves the landing page behind', async () => {
    const el = document.body.appendChild(document.createElement('div'));
    window.scrollTo = () => {};
    globalThis.fetch = () => new Promise<Response>(() => {});
    await act(async () => { root = createRoot(el); root.render(createElement(App)); });
    await act(async () => { el.querySelector('form')!.requestSubmit(); await new Promise(r => setTimeout(r, 20)); });
    expect(location.hash).toBe('#/read/usc-title-26');
    expect(el.querySelector('.landing')).toBeNull();
    expect(el.querySelector('footer')).toBeNull();
    expect(el.querySelector('.appbar')).not.toBeNull();
  });
});

describe('the license', () => {
  let root: ReturnType<typeof createRoot> | undefined;
  afterEach(() => { act(() => root?.unmount()); location.hash = ''; });
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

  it('is linked at the bottom of Home and shows the LICENSE file in full', async () => {
    const at = document.createElement('div');
    root = createRoot(at);
    act(() => root!.render(createElement(App)));
    const link = at.querySelector<HTMLAnchorElement>('.landing > .license-line:last-child a')!;
    expect(link.textContent).toBe('MIT License · Copyright © 2026 Luke Bonner');
    expect(link.getAttribute('href')).toBe('#/license');
    await act(async () => { location.hash = '#/license'; await new Promise(r => setTimeout(r, 20)); });
    const paragraphs = [...at.querySelectorAll('.license-text p')].map(p => p.textContent).join(' ');
    expect(flat(paragraphs)).toBe(flat(readFileSync('LICENSE', 'utf8')));
    expect(at.querySelector('a[href="https://github.com/lukeebonner-png/advanced-scroll/blob/main/LICENSE"]')).not.toBeNull();
  });
});
