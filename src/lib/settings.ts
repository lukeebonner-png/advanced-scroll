/** Settings, kept on this device only. The Scrolling part of them is the shared twin model
 *  (src/advanced-scroll/scrollSettings.ts); this file adds the host's own text size and appearance. */
import { useSyncExternalStore } from 'react';
import { readScrollingSettings, SCROLLING_DEFAULTS, type ScrollingSettings } from '../advanced-scroll/scrollSettings';

export type TextSize = 'device' | 1 | 2 | 3 | 4 | 5;
export type Appearance = 'device' | 'light' | 'dark';

export interface Settings extends ScrollingSettings {
  textSize: TextSize;
  appearance: Appearance;
  /** show a document in the font its file names, where it names one */
  retainOriginalFont: boolean;
  /** set the magnifier, labels, header and contents in the same font as the text */
  matchUiToDocFont: boolean;
}

export { FADE_MIN, FADE_MAX, secondsLabel } from '../advanced-scroll/scrollSettings';

export const DEFAULTS: Settings = { ...SCROLLING_DEFAULTS, textSize: 'device', appearance: 'device', retainOriginalFont: true, matchUiToDocFont: false };
/** v2: text size now starts at Match device, so choices saved by the first version are not carried over.
 *  Settings saved before fastAutoShow and sensitivity existed keep the same key; the missing fields read as their defaults. */
export const KEY = 'advanced-scroll:settings:v2';
/** Sizes 1–5, as in Common Prayer. */
export const TEXT_PX = [17, 19, 25, 33, 40] as const;

export function readSettings(raw: string | null): Settings {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<Settings>;
    return {
      ...readScrollingSettings(v),
      textSize: v.textSize === 'device' || (typeof v.textSize === 'number' && [1, 2, 3, 4, 5].includes(v.textSize)) ? v.textSize : DEFAULTS.textSize,
      appearance: v.appearance === 'light' || v.appearance === 'dark' ? v.appearance : 'device',
      retainOriginalFont: typeof v.retainOriginalFont === 'boolean' ? v.retainOriginalFont : DEFAULTS.retainOriginalFont,
      matchUiToDocFont: typeof v.matchUiToDocFont === 'boolean' ? v.matchUiToDocFont : DEFAULTS.matchUiToDocFont,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

const storage = () => { try { return window.localStorage; } catch { return null; } };
let current: Settings | null = null;
const listeners = new Set<() => void>();
const get = () => (current ??= readSettings(storage()?.getItem(KEY) ?? null));

/** data-theme and data-text on <html>; Match device leaves them off. */
export function applySettings(s: Settings = get()) {
  const root = document.documentElement;
  if (s.appearance === 'device') delete root.dataset.theme;
  else root.dataset.theme = s.appearance;
  if (s.textSize === 'device') delete root.dataset.text;
  else root.dataset.text = String(s.textSize);
}

export function saveSettings(patch: Partial<Settings>) {
  current = { ...get(), ...patch };
  try { storage()?.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ }
  applySettings(current);
  listeners.forEach(f => f());
}

export function useSettings(): Settings {
  return useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, get, () => DEFAULTS);
}
