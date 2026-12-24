// @vitest-environment jsdom
/** The new Scrolling controls: fast-scroll sensitivity, the auto-show switch, saved settings, and per-setting resets. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GATE, gateStep, type GateState } from '../src/advanced-scroll/scrollGate';
import {
  gateForSensitivity, parseScrollingSettings, readScrollingSettings, SCROLLING_DEFAULTS, SENSITIVITY_ON_SPEED, sensitivityLabel,
} from '../src/advanced-scroll/scrollSettings';
import { PageDisplay } from '../src/advanced-scroll/PageDisplay';
import { DEFAULTS, KEY, readSettings, saveSettings } from '../src/lib/settings';
import { SettingsPage } from '../src/ui/SettingsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('fast-scroll sensitivity', () => {
  it('keeps today\'s exact trigger at the default, 3', () => {
    expect(SCROLLING_DEFAULTS.sensitivity).toBe(3);
    expect(gateForSensitivity(3)).toBe(GATE);
    expect(gateForSensitivity(3).onSpeed).toBe(2.55);
    expect(gateForSensitivity(3).offSpeed).toBe(0.85);
  });
  it('runs from least sensitive (1) to most sensitive (5), offSpeed always a third of onSpeed', () => {
    expect([...SENSITIVITY_ON_SPEED]).toEqual([4.5, 3.4, 2.55, 1.9, 1.4]);
    for (let n = 1; n <= 5; n++) {
      const g = gateForSensitivity(n);
      expect(g.onSpeed).toBe(SENSITIVITY_ON_SPEED[n - 1]);
      expect(g.offSpeed).toBeCloseTo(g.onSpeed / 3, 10);
      if (n > 1) expect(g.onSpeed).toBeLessThan(gateForSensitivity(n - 1).onSpeed);
      expect({ ...g, onSpeed: 0, offSpeed: 0 }).toEqual({ ...GATE, onSpeed: 0, offSpeed: 0 });
    }
    for (const bad of [0, 6, 2.5, NaN, '4', null, undefined]) expect(gateForSensitivity(bad as number)).toBe(GATE);
  });
  it('labels each step so higher plainly means more sensitive', () => {
    expect([1, 2, 3, 4, 5].map(sensitivityLabel)).toEqual(['1 · Least sensitive', '2 · Less sensitive', '3 · Default', '4 · More sensitive', '5 · Most sensitive']);
  });

  /** Steady scroll at a speed in screen heights per second, 16 ms frames, for about 1.3 s. */
  const opens = (speed: number, level: number) => {
    const cfg = gateForSensitivity(level);
    const px = speed * 800 * 0.016;
    let state: GateState = { t: 0, y: 0, ema: 0, fastSince: null, fastY: null };
    for (let i = 1; i <= 80; i++) {
      const r = gateStep(state, { t: i * 16, y: i * px, vh: 800 }, cfg);
      state = r.state;
      if (r.fast) return true;
    }
    return false;
  };
  it('gateStep: minimum, default and maximum sensitivity each trigger at their own speed', () => {
    // 2.2 screens/s: under today's 2.55, over the most sensitive 1.9
    expect(opens(2.2, 3)).toBe(false);
    expect(opens(2.2, 5)).toBe(true);
    expect(opens(2.2, 1)).toBe(false);
    // 3.0 screens/s: over today's trigger, under the least sensitive 4.5
    expect(opens(3.0, 3)).toBe(true);
    expect(opens(3.0, 1)).toBe(false);
    expect(opens(3.0, 5)).toBe(true);
    // 5 screens/s opens at every sensitivity; reading pace (about 0.4) opens at none
    for (let n = 1; n <= 5; n++) { expect(opens(5, n)).toBe(true); expect(opens(0.4, n)).toBe(false); }
    // the default sensitivity behaves exactly like GATE
    for (const v of [1.5, 2.2, 2.5, 2.6, 3, 4.4, 4.6]) expect(opens(v, 3)).toBe(opens(v, 99));
  });
});

describe('saved scrolling settings', () => {
  it('defaults: auto-show on, sensitivity 3', () => {
    expect(readScrollingSettings(null)).toEqual({ magnifier: true, scrollbar: true, fastAutoShow: true, sensitivity: 3, fadeSec: 2 });
    expect(DEFAULTS.fastAutoShow).toBe(true);
    expect(DEFAULTS.sensitivity).toBe(3);
  });
  it('migrates settings saved before the new fields existed, keeping the old choices', () => {
    const old = JSON.stringify({ magnifier: false, scrollbar: true, textSize: 4, appearance: 'dark', fadeSec: 5 });
    expect(readSettings(old)).toEqual({ magnifier: false, scrollbar: true, fastAutoShow: true, sensitivity: 3, fadeSec: 5, textSize: 4, appearance: 'dark', retainOriginalFont: true, matchUiToDocFont: false });
  });
  it('rejects junk in the new fields', () => {
    expect(readSettings(JSON.stringify({ fastAutoShow: 'no', sensitivity: 9 })).fastAutoShow).toBe(true);
    expect(readSettings(JSON.stringify({ sensitivity: 9 })).sensitivity).toBe(3);
    expect(readSettings(JSON.stringify({ sensitivity: 0 })).sensitivity).toBe(3);
    expect(readSettings(JSON.stringify({ fastAutoShow: false, sensitivity: 5 }))).toMatchObject({ fastAutoShow: false, sensitivity: 5 });
    expect(parseScrollingSettings('{bad')).toEqual(SCROLLING_DEFAULTS);
  });
  it('keeps the v2 key, so nothing saved is lost', () => {
    expect(KEY).toBe('advanced-scroll:settings:v2');
  });
});

describe('the Settings page controls', () => {
  let el: HTMLDivElement, root: ReturnType<typeof createRoot>;
  const mount = async () => { await act(async () => { root.render(createElement(SettingsPage, { done: '#/' })); }); };
  const resetFor = (name: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="Reset ${name} to default"]`)!;
  const byLabel = (text: string) => [...el.querySelectorAll('label')].find(l => (l.matches('.set-label') ? l : l.querySelector('.set-label'))?.textContent === text)!.control as HTMLInputElement;
  const click = async (b: HTMLElement) => { await act(async () => { b.click(); }); };
  const setRange = async (input: HTMLInputElement, v: number) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(v));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  beforeEach(async () => {
    localStorage.clear();
    saveSettings({ ...DEFAULTS });
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
    await mount();
  });
  afterEach(() => { act(() => root.unmount()); el.remove(); localStorage.clear(); });

  const NAMES = ['Text size', 'Appearance', 'Magnifying fuzz box', 'Scroll bar fuzz box', 'Auto-show on fast scroll', 'Fast-scroll sensitivity', 'Magnifier fade', 'Retain original document font', 'Match UI to document font'];

  it('has a Reset to default for every setting, all disabled at defaults, and Reset all disabled too', () => {
    for (const n of NAMES) { expect(resetFor(n), n).not.toBeNull(); expect(resetFor(n).disabled, n).toBe(true); }
    expect(el.querySelectorAll('.set-reset')).toHaveLength(NAMES.length);
    expect(el.querySelector<HTMLButtonElement>('.set-end button')!.disabled).toBe(true);
    expect(el.textContent).toContain('Match device is the default.');
    expect(el.textContent).not.toContain('2 is the default.');
  });

  it('shows the new auto-show switch (on) and sensitivity slider (3 · Default)', () => {
    expect(byLabel('Auto-show on fast scroll').checked).toBe(true);
    const s = byLabel('Fast-scroll sensitivity');
    expect([s.min, s.max, s.step, s.value]).toEqual(['1', '5', '1', '3']);
    expect(s.getAttribute('aria-valuetext')).toBe('3 · Default');
    expect(el.textContent).toContain('Higher means the magnifier appears at a slower scroll');
  });

  it('each reset returns only its own setting to default', async () => {
    await click(byLabel('Auto-show on fast scroll'));
    await setRange(byLabel('Fast-scroll sensitivity'), 5);
    await setRange(byLabel('Magnifier fade'), 6);
    await click([...el.querySelectorAll<HTMLInputElement>('input[name=text]')].find(i => i.value === '4')!);
    await click([...el.querySelectorAll<HTMLInputElement>('input[name=appearance]')].find(i => i.value === 'dark')!);
    await click(byLabel('Scroll bar fuzz box'));
    await click(byLabel('Retain original document font'));
    await click(byLabel('Match UI to document font'));
    const saved = () => JSON.parse(localStorage.getItem(KEY)!);
    expect(saved()).toMatchObject({ fastAutoShow: false, sensitivity: 5, fadeSec: 6, textSize: 4, appearance: 'dark', scrollbar: false });
    for (const n of NAMES.filter(n => n !== 'Magnifying fuzz box')) expect(resetFor(n).disabled, n).toBe(false);
    expect(el.querySelector<HTMLButtonElement>('.set-end button')!.disabled).toBe(false);

    await click(resetFor('Fast-scroll sensitivity'));
    expect(saved()).toMatchObject({ sensitivity: 3, fastAutoShow: false, fadeSec: 6 });
    expect(resetFor('Fast-scroll sensitivity').disabled).toBe(true);
    await click(resetFor('Auto-show on fast scroll'));
    expect(saved().fastAutoShow).toBe(true);
    await click(resetFor('Text size'));
    expect(saved()).toMatchObject({ textSize: 'device', appearance: 'dark' });
    await click(resetFor('Appearance'));
    expect(saved().appearance).toBe('device');
    await click(resetFor('Magnifier fade'));
    expect(saved().fadeSec).toBe(2);
    await click(resetFor('Scroll bar fuzz box'));
    expect(saved().scrollbar).toBe(true);
    await click(resetFor('Retain original document font'));
    expect(saved()).toMatchObject({ retainOriginalFont: true, matchUiToDocFont: true });
    await click(resetFor('Match UI to document font'));
    expect(saved().matchUiToDocFont).toBe(false);
    for (const n of NAMES) expect(resetFor(n).disabled, n).toBe(true);
  });

  it('Reset all to defaults restores everything at once', async () => {
    await click(byLabel('Magnifying fuzz box'));
    await click(resetFor('Magnifying fuzz box').ownerDocument.querySelector<HTMLButtonElement>('.set-end button')!);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(DEFAULTS);
  });

  it('dims and disables the magnifier sub-controls while the magnifier is off, and says why', async () => {
    await setRange(byLabel('Fast-scroll sensitivity'), 1);
    await click(byLabel('Magnifying fuzz box'));
    const auto = byLabel('Auto-show on fast scroll'), sens = byLabel('Fast-scroll sensitivity');
    expect(auto.disabled).toBe(true);
    expect(sens.disabled).toBe(true);
    expect(el.querySelector('.set-sub')!.classList.contains('is-off')).toBe(true);
    expect(el.querySelector('.set-needs-note')!.textContent).toBe('Applies when Magnifying fuzz box is on.');
    // the choice is kept, and comes back when the magnifier is turned on again
    expect(sens.value).toBe('1');
    expect(resetFor('Magnifying fuzz box').disabled).toBe(false);
    await click(resetFor('Magnifying fuzz box'));
    expect(byLabel('Auto-show on fast scroll').disabled).toBe(false);
    expect(byLabel('Fast-scroll sensitivity').value).toBe('1');
  });
});

describe('PageDisplay fast-scroll auto-show', () => {
  let el: HTMLDivElement, root: ReturnType<typeof createRoot>, clock = 0;
  const place = { page: '1', section: null };
  const feed = { get: () => place, subscribe: () => () => {} };
  const frame = () => document.getElementById('book-scroll')!;
  const shown = () => el.querySelector('.pdx')!.classList.contains('is-on');

  beforeEach(() => {
    clock = 1000;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    performance.now = () => clock;
    const host = document.body.appendChild(document.createElement('div'));
    host.id = 'book-scroll';
    host.className = 'book-scroll';
    el = document.body.appendChild(document.createElement('div'));
    root = createRoot(el);
  });
  afterEach(() => { act(() => root.unmount()); el.remove(); document.getElementById('book-scroll')?.remove(); });

  const render = async (props: Record<string, unknown>) => {
    await act(async () => {
      root.render(createElement(PageDisplay, {
        titles: { a: 'A' }, reading: feed, scrub: [{ id: 'a', start: 1, end: 400 }], onJump: async () => true, ...props,
      } as never));
    });
  };
  /** A finger flick: touch, then scroll frames at a steady speed. */
  const flick = async (speed: number, frames = 40) => {
    await act(async () => { window.dispatchEvent(new Event('touchstart')); });
    const px = speed * window.innerHeight * 0.016;
    for (let i = 1; i <= frames; i++) {
      clock += 16;
      frame().scrollTop += px;
      await act(async () => { frame().dispatchEvent(new Event('scroll')); });
    }
  };
  const keyJump = async () => {
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' })); });
    clock += 16;
    frame().scrollTop += 300;
    await act(async () => { frame().dispatchEvent(new Event('scroll')); });
  };
  const grabThumb = async () => {
    const thumb = el.querySelector<HTMLElement>('.pd-thumb')!;
    thumb.setPointerCapture = () => {};
    await act(async () => {
      thumb.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, button: 0 }), { pointerId: 1, pointerType: 'mouse' }));
    });
  };

  it('by default a fast scroll brings the display up (today\'s behaviour)', async () => {
    await render({});
    await flick(4);
    expect(shown()).toBe(true);
  });
  it('auto-show off: a fast scroll leaves the page alone, and grabbing the scroll bar still brings it up', async () => {
    await render({ fastAutoShow: false });
    await flick(6);
    expect(shown()).toBe(false);
    await grabThumb();
    expect(shown()).toBe(true);
  });
  it('auto-show off: a keyboard page jump leaves the page alone too', async () => {
    await render({ fastAutoShow: false });
    await keyJump();
    expect(shown()).toBe(false);
  });
  it('auto-show on: a keyboard page jump brings it up', async () => {
    await render({});
    await keyJump();
    expect(shown()).toBe(true);
  });
  it('auto-show off with the magnifier off: the scroll bar map still comes up as before', async () => {
    await render({ fastAutoShow: false, magnify: false });
    await flick(6);
    expect(shown()).toBe(true);
  });
  it('sensitivity: a 2.2 screens/s scroll stays down at the default and comes up at 5', async () => {
    await render({ gateConfig: gateForSensitivity(3) });
    await flick(2.2, 60);
    expect(shown()).toBe(false);
    await render({ gateConfig: gateForSensitivity(5) });
    await flick(2.2, 60);
    expect(shown()).toBe(true);
  });
});
