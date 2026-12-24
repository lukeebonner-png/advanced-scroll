// @vitest-environment jsdom
/** Settings, the preview chooser and what Preview opens. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { DEFAULT_PREVIEW } from '../src/lib/documents';
import { DEFAULTS, FADE_MAX, FADE_MIN, readSettings, secondsLabel, TEXT_PX } from '../src/lib/settings';
import { Landing } from '../src/ui/Landing';
import { SettingsPage } from '../src/ui/SettingsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const html = (el: React.ReactElement) => { const d = document.createElement('div'); d.innerHTML = renderToStaticMarkup(el); return d; };

describe('settings defaults', () => {
  it('matches the device for text and appearance, and fades after 2 seconds', () => {
    expect(DEFAULTS).toEqual({ magnifier: true, scrollbar: true, textSize: 'device', appearance: 'device', fadeSec: 2 });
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
  const page = html(createElement(SettingsPage, { done: '#/', reading: '#/read/kjv' }));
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
    const r = page.querySelector('input[type=range]')!;
    expect([r.getAttribute('min'), r.getAttribute('max'), r.getAttribute('step')]).toEqual(['1', '8', '1']);
    expect(page.querySelector('select')).toBeNull();
  });
  it('keeps Back to reading and Home apart, with Done in the top bar', () => {
    const links = [...page.querySelectorAll('.set-nav a')].map(a => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([['Back to reading', '#/read/kjv'], ['Home', '#/']]);
    expect(page.querySelector('.appbar .set-done')!.textContent).toBe('Done');
    expect(page.querySelector('button.link')!.textContent).toBe('Reset to defaults');
  });
});

describe('the preview chooser', () => {
  const page = html(createElement(Landing));
  it('is one dropdown, longest first, and one Preview button', () => {
    expect([...page.querySelectorAll('option')].map(o => o.textContent)).toEqual([
      'U.S. Code Title 26 (4,213 pp)', 'Title 26, Subtitle A (2,540 pp)', 'King James Bible (1,704 pp)', 'American Standard Version (1,436 pp)', 'Federalist Papers (550 pp)',
    ]);
    expect(page.querySelectorAll('select')).toHaveLength(1);
    expect([...page.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Preview']);
    expect(page.querySelector('[role=tab]')).toBeNull();
    expect(DEFAULT_PREVIEW).toBe('usc-title-26');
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
